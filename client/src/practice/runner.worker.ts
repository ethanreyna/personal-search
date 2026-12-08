// Runs submitted code away from the page. It has no DOM access and the page
// terminates it if it runs too long (an infinite loop, say).
import { loadSolution, runTest } from './check';
import type { FunctionProblem, TestCase } from './types';

export interface RunRequest {
  code: string;
  problem: Pick<FunctionProblem, 'fn' | 'params' | 'returns' | 'compare'>;
  tests: Array<TestCase & { index: number }>;
}

const fmt = (v: unknown): string => {
  if (typeof v === 'string') return v;
  try {
    return JSON.stringify(v) ?? String(v);
  } catch {
    return String(v);
  }
};

// Typed by hand: the client's TypeScript settings use the page (DOM) types, not the worker ones.
const ctx = self as unknown as { postMessage(m: unknown): void; onmessage: ((e: MessageEvent<RunRequest>) => void) | null };

ctx.onmessage = (e) => {
  const { code, problem, tests } = e.data;
  let logs: string[] = [];
  const capture = (...args: unknown[]) => {
    if (logs.length < 50) logs.push(args.map(fmt).join(' ').slice(0, 500));
  };
  console.log = capture;
  console.info = capture;
  console.warn = capture;
  console.error = capture;

  let f: (...args: unknown[]) => unknown;
  try {
    f = loadSolution(code, problem.fn);
  } catch (err) {
    ctx.postMessage({ type: 'error', error: err instanceof Error ? `${err.name}: ${err.message}` : String(err), logs });
    return;
  }
  for (const t of tests) {
    logs = [];
    ctx.postMessage({ type: 'result', result: runTest(f, problem, t, t.index, logs) });
  }
  ctx.postMessage({ type: 'done' });
};
