import { describe, expect, it } from 'vitest';
import { PROBLEMS, TOPICS } from './problems';
import { fromTree, loadSolution, runTest, sameValue, toTree } from './check';

describe('built-in problems', () => {
  it('have unique ids and known topics', () => {
    expect(new Set(PROBLEMS.map((p) => p.id)).size).toBe(PROBLEMS.length);
    for (const p of PROBLEMS) expect(TOPICS).toContain(p.topic);
  });

  it.each(PROBLEMS.map((p) => [p.id, p] as const))('%s: reference solution passes every test', (_, p) => {
    expect(p.tests.some((t) => !t.hidden)).toBe(true);
    const f = loadSolution(p.solution, p.fn);
    p.tests.forEach((t, i) => {
      const r = runTest(f, p, t, i);
      expect(r.error, `test ${i}`).toBeUndefined();
      expect(r.passed, `test ${i}: got ${JSON.stringify(r.actual)}`).toBe(true);
    });
  });
});

describe('checking', () => {
  it('round-trips trees', () => {
    expect(fromTree(toTree([3, 9, 20, null, null, 15, 7]))).toEqual([3, 9, 20, null, null, 15, 7]);
    expect(fromTree(toTree([1, null, 2]))).toEqual([1, null, 2]);
  });
  it('compares unordered groups', () => {
    expect(sameValue([['b', 'a'], ['c']], [['c'], ['a', 'b']], 'groups')).toBe(true);
    expect(sameValue([1, 2], [2, 1], 'exact')).toBe(false);
  });
  it('reports a missing function and wrong answers', () => {
    expect(() => loadSolution('const x = 1;', 'f')).toThrow(/named f/);
    const p = PROBLEMS[0];
    const r = runTest(loadSolution('function pairWithSum() { return [0, 0]; }', p.fn), p, p.tests[0], 0);
    expect(r.passed).toBe(false);
  });
});
