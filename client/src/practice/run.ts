import sqlWasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { sameValue } from './check';
import type { FunctionProblem, Language, Problem, RunOutcome, SqlProblem, TestResult } from './types';
import { isSql } from './types';
import type { RunRequest } from './runner.worker';
import type { PythonMessage } from './python.worker';
import type { SqlRunRequest } from './sql.worker';

const TIME_LIMIT_MS = 5000;
const TIMEOUT_TEXT = `Stopped after ${TIME_LIMIT_MS / 1000} seconds. Check for an infinite loop, or a slower approach than needed.`;

/** pairWithSum → pair_with_sum, for Python. */
export const pythonName = (fn: string) => fn.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

export function languagesFor(p: Problem): Array<[Language, string]> {
  return isSql(p)
    ? [['sql', 'SQL (SQLite)']]
    : [
        ['javascript', 'JavaScript'],
        ['typescript', 'TypeScript'],
        ['python', 'Python'],
      ];
}

/** TypeScript is run by stripping its types; nothing is type-checked. The converter loads on first use. */
async function toJavaScript(code: string, language: Language): Promise<string> {
  if (language !== 'typescript') return code;
  const { transform } = await import('sucrase');
  return transform(code, { transforms: ['typescript'], disableESTransforms: true }).code;
}

const selectTests = <T extends { hidden?: boolean }>(tests: T[], which: 'visible' | 'all') =>
  tests.map((t, index) => ({ ...t, index })).filter((t) => which === 'all' || !t.hidden);

export interface RunCallbacks {
  onResult?: (r: TestResult) => void;
  /** Progress that isn't a test result, like "Loading Python…". */
  onStatus?: (s: string | null) => void;
}

/** Runs the code against the problem's tests in a Web Worker, reporting each result as it finishes. */
export async function runCode(problem: Problem, code: string, language: Language, which: 'visible' | 'all', cb: RunCallbacks = {}): Promise<RunOutcome> {
  if (isSql(problem)) return runSql(problem, code, which, cb);
  if (language === 'python') return runPython(problem, code, which, cb);
  return runJavaScript(problem, code, language, which, cb);
}

/** Runs a worker job with the time limit, collecting results until it says it's done. */
function collect(
  worker: Worker,
  start: () => void,
  handle: (m: any, push: (r: TestResult) => void) => void,
  cb: RunCallbacks,
  opts: { startTimerOn?: string; onTimeout?: () => void; keepAlive?: boolean } = {}
): Promise<RunOutcome> {
  const started = performance.now();
  const results: TestResult[] = [];
  return new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      timer = setTimeout(() => {
        worker.terminate();
        opts.onTimeout?.();
        finish({ timedOut: true, error: TIMEOUT_TEXT }, true);
      }, TIME_LIMIT_MS);
    };
    const finish = (extra: Partial<RunOutcome> = {}, terminated = false) => {
      clearTimeout(timer);
      worker.onmessage = null;
      worker.onerror = null;
      if (!opts.keepAlive && !terminated) worker.terminate();
      resolve({ results, ms: performance.now() - started, ...extra });
    };
    const push = (r: TestResult) => {
      results.push(r);
      cb.onResult?.(r);
    };
    worker.onmessage = (e) => {
      const m = e.data;
      if (m.type === opts.startTimerOn) arm();
      else if (m.type === 'error') finish({ error: m.error });
      else if (m.type === 'done') finish();
      else handle(m, push);
    };
    worker.onerror = (e) => {
      e.preventDefault();
      worker.terminate();
      opts.onTimeout?.();
      finish({ error: e.message || 'The code crashed' }, true);
    };
    if (!opts.startTimerOn) arm();
    start();
  });
}

async function runJavaScript(problem: FunctionProblem, code: string, language: Language, which: 'visible' | 'all', cb: RunCallbacks) {
  let js: string;
  try {
    js = await toJavaScript(code, language);
  } catch (err) {
    return { results: [], error: `SyntaxError: ${err instanceof Error ? err.message : String(err)}`, ms: 0 };
  }
  const worker = new Worker(new URL('./runner.worker.ts', import.meta.url), { type: 'module' });
  const req: RunRequest = {
    code: js,
    problem: { fn: problem.fn, params: problem.params, returns: problem.returns, compare: problem.compare },
    tests: selectTests(problem.tests, which),
  };
  return collect(worker, () => worker.postMessage(req), (m, push) => m.type === 'result' && push(m.result), cb);
}

function runSql(problem: SqlProblem, query: string, which: 'visible' | 'all', cb: RunCallbacks) {
  const worker = new Worker(new URL('./sql.worker.ts', import.meta.url), { type: 'module' });
  const req: SqlRunRequest = { wasmUrl: new URL(sqlWasmUrl, location.href).href, query, tables: problem.tables, ordered: problem.ordered, tests: selectTests(problem.tests, which) };
  return collect(worker, () => worker.postMessage(req), (m, push) => m.type === 'result' && push(m.result), cb);
}

// Python stays loaded between runs: Pyodide takes a few seconds to start.
let python: { worker: Worker; ready: Promise<void> } | null = null;

function pythonWorker(cb: RunCallbacks): Promise<Worker> {
  if (!python) {
    const worker = new Worker(new URL('./python.worker.ts', import.meta.url), { type: 'module' });
    cb.onStatus?.('Loading Python (about 10 MB the first time, then cached)…');
    const ready = new Promise<void>((resolve, reject) => {
      worker.onmessage = (e) => (e.data.type === 'ready' ? resolve() : e.data.type === 'error' ? reject(new Error(e.data.error)) : undefined);
      worker.onerror = (e) => reject(new Error(e.message || 'Python failed to load'));
    });
    worker.postMessage({ type: 'load' } satisfies PythonMessage);
    python = { worker, ready };
    ready.catch(() => {
      worker.terminate();
      python = null;
    });
  }
  const p = python;
  return p.ready.then(() => p.worker);
}

/** Starts loading Python in the background, so the first run doesn't wait as long. */
export function warmPython() {
  pythonWorker({}).catch(() => undefined);
}

async function runPython(problem: FunctionProblem, code: string, which: 'visible' | 'all', cb: RunCallbacks): Promise<RunOutcome> {
  let worker: Worker;
  try {
    worker = await pythonWorker(cb);
  } catch (err) {
    return { results: [], error: err instanceof Error ? err.message : String(err), ms: 0 };
  } finally {
    cb.onStatus?.(null);
  }
  const msg: PythonMessage = {
    type: 'run',
    code,
    fnNames: [pythonName(problem.fn), problem.fn],
    problem: { params: problem.params, returns: problem.returns },
    tests: selectTests(problem.tests, which),
  };
  return collect(
    worker,
    () => worker.postMessage(msg),
    (m, push) => {
      if (m.type !== 'raw') return;
      const { test, raw } = m;
      push({
        index: test.index,
        args: test.args,
        expected: test.expected,
        hidden: test.hidden,
        actual: raw.actual,
        error: raw.error,
        logs: raw.logs ?? [],
        ms: raw.ms ?? 0,
        passed: !raw.error && sameValue(raw.actual, test.expected, problem.compare),
      });
    },
    cb,
    {
      startTimerOn: 'started',
      keepAlive: true,
      onTimeout: () => {
        python = null;
      },
    }
  );
}

const TS_TYPES: Record<string, string> = {
  number: 'number',
  'number[]': 'number[]',
  'number[][]': 'number[][]',
  string: 'string',
  'string[]': 'string[]',
  'string[][]': 'string[][]',
  boolean: 'boolean',
  tree: 'TreeNode | null',
  list: 'ListNode | null',
  object: 'Record<string, unknown>',
};

const PY_TYPES: Record<string, string> = {
  number: 'int',
  'number[]': 'list[int]',
  'number[][]': 'list[list[int]]',
  string: 'str',
  'string[]': 'list[str]',
  'string[][]': 'list[list[str]]',
  boolean: 'bool',
  tree: 'TreeNode | None',
  list: 'ListNode | None',
  object: 'dict',
};

/** An empty function with the right name and parameters (or an empty query), plus notes on what's available. */
export function starterCode(p: Problem, language: Language): string {
  if (isSql(p)) return `-- Tables: ${p.tables.map((t) => t.name).join(', ')}\nSELECT\n`;
  const usesList = p.params.some((x) => x.type === 'list') || p.returns === 'list';
  const usesTree = p.params.some((x) => x.type === 'tree') || p.returns === 'tree';
  const c = language === 'python' ? '#' : '//';
  const notes = [
    usesList ? `${c} ListNode is available: ListNode(val, next)${language === 'python' ? '' : ' with new'}` : '',
    usesTree ? `${c} TreeNode is available: TreeNode(val, left, right)${language === 'python' ? '' : ' with new'}` : '',
  ].filter(Boolean);
  const head = notes.length ? `${notes.join('\n')}\n\n` : '';
  if (language === 'python') {
    const params = p.params.map((x) => `${x.name}: ${PY_TYPES[x.type]}`).join(', ');
    return `${head}def ${pythonName(p.fn)}(${params}) -> ${PY_TYPES[p.returns]}:\n    pass\n`;
  }
  if (language === 'typescript') {
    const params = p.params.map((x) => `${x.name}: ${TS_TYPES[x.type]}`).join(', ');
    return `${head}function ${p.fn}(${params}): ${TS_TYPES[p.returns]} {\n  \n}\n`;
  }
  return `${head}function ${p.fn}(${p.params.map((x) => x.name).join(', ')}) {\n  \n}\n`;
}
