// Shared by the in-browser runner and the unit tests: builds inputs, loads a
// solution, and compares what it returns with what's expected.
import type { Compare, FunctionProblem, TestCase, TestResult, ValueType } from './types';

export class ListNode {
  constructor(
    public val: number,
    public next: ListNode | null = null
  ) {}
}

export class TreeNode {
  constructor(
    public val: number,
    public left: TreeNode | null = null,
    public right: TreeNode | null = null
  ) {}
}

export function toList(values: number[]): ListNode | null {
  let head: ListNode | null = null;
  for (let i = values.length - 1; i >= 0; i--) head = new ListNode(values[i], head);
  return head;
}

export function fromList(head: unknown): number[] {
  const out: number[] = [];
  let node = head as ListNode | null;
  while (node && out.length < 10_000) {
    out.push(node.val);
    node = node.next;
  }
  return out;
}

/** Level order with nulls for gaps: [3, 9, 20, null, null, 15, 7]. */
export function toTree(values: Array<number | null>): TreeNode | null {
  if (!values.length || values[0] == null) return null;
  const root = new TreeNode(values[0]);
  const queue: TreeNode[] = [root];
  let i = 1;
  while (queue.length && i < values.length) {
    const node = queue.shift()!;
    const l = values[i++];
    if (l != null) queue.push((node.left = new TreeNode(l)));
    const r = values[i++];
    if (r != null && i <= values.length) queue.push((node.right = new TreeNode(r)));
  }
  return root;
}

export function fromTree(root: unknown): Array<number | null> {
  const out: Array<number | null> = [];
  const queue: Array<TreeNode | null> = [root as TreeNode | null];
  while (queue.length && out.length < 10_000) {
    const node = queue.shift()!;
    out.push(node ? node.val : null);
    if (node) queue.push(node.left, node.right);
  }
  while (out.length && out[out.length - 1] === null) out.pop();
  return out;
}

const clone = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

export function toInput(value: unknown, type: ValueType): unknown {
  if (type === 'list') return toList(value as number[]);
  if (type === 'tree') return toTree(value as Array<number | null>);
  return clone(value);
}

export function fromOutput(value: unknown, type: ValueType): unknown {
  if (type === 'list') return fromList(value);
  if (type === 'tree') return fromTree(value);
  return value;
}

const key = (v: unknown) => JSON.stringify(v);

function normalize(v: unknown, mode: Compare): unknown {
  if (!Array.isArray(v) || mode === 'exact') return v;
  const inner = mode === 'groups' ? v.map((x) => (Array.isArray(x) ? [...x].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0)) : x)) : v;
  return [...inner].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
}

export function sameValue(actual: unknown, expected: unknown, mode: Compare = 'exact'): boolean {
  return key(normalize(actual, mode)) === key(normalize(expected, mode));
}

/** Compiles code that defines `fn` and returns that function. Throws on syntax errors or a missing function. */
export function loadSolution(code: string, fn: string): (...args: unknown[]) => unknown {
  const factory = new Function('ListNode', 'TreeNode', `"use strict";\n${code}\n;return typeof ${fn} === 'function' ? ${fn} : undefined;`);
  const f = factory(ListNode, TreeNode);
  if (typeof f !== 'function') throw new Error(`Define a function named ${fn}.`);
  return f;
}

/** Runs one test, capturing console output through `log`. */
export function runTest(
  f: (...args: unknown[]) => unknown,
  problem: Pick<FunctionProblem, 'params' | 'returns' | 'compare'>,
  test: TestCase,
  index: number,
  logs: string[] = []
): TestResult {
  const started = performance.now();
  const base = { index, args: test.args, expected: test.expected, hidden: test.hidden, logs };
  try {
    const args = test.args.map((a, i) => toInput(a, problem.params[i]?.type ?? 'object'));
    const actual = clone(fromOutput(f(...args), problem.returns));
    return { ...base, actual, passed: sameValue(actual, test.expected, problem.compare), ms: performance.now() - started };
  } catch (err) {
    return { ...base, passed: false, error: err instanceof Error ? `${err.name}: ${err.message}` : String(err), ms: performance.now() - started };
  }
}
