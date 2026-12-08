import { describe, expect, it } from 'vitest';
import initSqlJs from 'sql.js';
import { FUNCTION_PROBLEMS, PROBLEMS, TOPICS } from './problems';
import { SQL_PROBLEMS } from './sqlProblems';
import { fromTree, loadSolution, runTest, sameValue, toTree } from './check';
import { runQuery, sameRows, setupSql } from './sqlCheck';
import { pythonName } from './run';

describe('built-in problems', () => {
  it('have unique ids and known topics', () => {
    expect(new Set(PROBLEMS.map((p) => p.id)).size).toBe(PROBLEMS.length);
    for (const p of PROBLEMS) expect(TOPICS).toContain(p.topic);
    for (const p of PROBLEMS) expect(p.tests.some((t) => !t.hidden)).toBe(true);
  });

  it.each(FUNCTION_PROBLEMS.map((p) => [p.id, p] as const))('%s: reference solution passes every test', (_, p) => {
    const f = loadSolution(p.solution, p.fn);
    p.tests.forEach((t, i) => {
      const r = runTest(f, p, t, i);
      expect(r.error, `test ${i}`).toBeUndefined();
      expect(r.passed, `test ${i}: got ${JSON.stringify(r.actual)}`).toBe(true);
    });
  });

  it.each(SQL_PROBLEMS.map((p) => [p.id, p] as const))('%s: reference query passes every dataset', async (_, p) => {
    const SQL = await initSqlJs();
    p.tests.forEach((t, i) => {
      const db = new SQL.Database();
      db.exec(setupSql(p.tables, t.data));
      const actual = runQuery(db, p.solution);
      db.close();
      expect(sameRows(actual, t.expected, p.ordered), `dataset ${i}: got ${JSON.stringify(actual.rows)}`).toBe(true);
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
    const p = FUNCTION_PROBLEMS[0];
    const r = runTest(loadSolution('function pairWithSum() { return [0, 0]; }', p.fn), p, p.tests[0], 0);
    expect(r.passed).toBe(false);
  });
  it('compares SQL rows with and without order', () => {
    const e = { columns: ['a'], rows: [[1], [2]] };
    expect(sameRows({ columns: ['x'], rows: [[2], [1]] }, e)).toBe(true);
    expect(sameRows({ columns: ['x'], rows: [[2], [1]] }, e, true)).toBe(false);
    expect(sameRows({ columns: ['x', 'y'], rows: [[1, 0], [2, 0]] }, e)).toBe(false);
    expect(sameRows({ columns: ['x'], rows: [[35.500000001]] }, { columns: ['a'], rows: [[35.5]] })).toBe(true);
  });
  it('names Python functions in snake case', () => {
    expect(pythonName('pairWithSum')).toBe('pair_with_sum');
    expect(pythonName('chunk')).toBe('chunk');
  });
});
