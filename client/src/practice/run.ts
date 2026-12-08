import type { Language, Problem, RunOutcome, TestResult } from './types';
import type { RunRequest } from './runner.worker';

const TIME_LIMIT_MS = 5000;

/** TypeScript is run by stripping its types; nothing is type-checked. The converter loads on first use. */
async function toJavaScript(code: string, language: Language): Promise<string> {
  if (language === 'javascript') return code;
  const { transform } = await import('sucrase');
  return transform(code, { transforms: ['typescript'], disableESTransforms: true }).code;
}

/** Runs the code against the given tests in a Web Worker, reporting each result as it finishes. */
export async function runCode(
  problem: Problem,
  code: string,
  language: Language,
  which: 'visible' | 'all',
  onResult?: (r: TestResult) => void
): Promise<RunOutcome> {
  const started = performance.now();
  const results: TestResult[] = [];
  const tests = problem.tests.map((t, index) => ({ ...t, index })).filter((t) => which === 'all' || !t.hidden);

  let js: string;
  try {
    js = await toJavaScript(code, language);
  } catch (err) {
    return { results, error: `SyntaxError: ${err instanceof Error ? err.message : String(err)}`, ms: 0 };
  }

  return new Promise((resolve) => {
    const worker = new Worker(new URL('./runner.worker.ts', import.meta.url), { type: 'module' });
    const finish = (extra: Partial<RunOutcome> = {}) => {
      clearTimeout(timer);
      worker.terminate();
      resolve({ results, ms: performance.now() - started, ...extra });
    };
    const timer = setTimeout(
      () => finish({ timedOut: true, error: `Stopped after ${TIME_LIMIT_MS / 1000} seconds. Check for an infinite loop, or a slower approach than needed.` }),
      TIME_LIMIT_MS
    );
    worker.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'result') {
        results.push(m.result);
        onResult?.(m.result);
      } else if (m.type === 'error') finish({ error: m.error });
      else if (m.type === 'done') finish();
    };
    worker.onerror = (e) => {
      e.preventDefault();
      finish({ error: e.message || 'The code crashed' });
    };
    const req: RunRequest = { code: js, problem: { fn: problem.fn, params: problem.params, returns: problem.returns, compare: problem.compare }, tests };
    worker.postMessage(req);
  });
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

/** An empty function with the right name and parameters, plus a note on node shapes when needed. */
export function starterCode(p: Problem, language: Language): string {
  const usesList = p.params.some((x) => x.type === 'list') || p.returns === 'list';
  const usesTree = p.params.some((x) => x.type === 'tree') || p.returns === 'tree';
  const notes = [
    usesList ? '// ListNode { val, next } is available: new ListNode(val, next)' : '',
    usesTree ? '// TreeNode { val, left, right } is available: new TreeNode(val, left, right)' : '',
  ].filter(Boolean);
  const head = notes.length ? `${notes.join('\n')}\n\n` : '';
  if (language === 'typescript') {
    const params = p.params.map((x) => `${x.name}: ${TS_TYPES[x.type]}`).join(', ');
    return `${head}function ${p.fn}(${params}): ${TS_TYPES[p.returns]} {\n  \n}\n`;
  }
  return `${head}function ${p.fn}(${p.params.map((x) => x.name).join(', ')}) {\n  \n}\n`;
}
