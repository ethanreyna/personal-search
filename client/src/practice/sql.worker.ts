// Runs a query against each dataset in its own fresh SQLite database.
import initSqlJs from 'sql.js';
import { runQuery, sameRows, setupSql } from './sqlCheck';
import type { SqlTable, SqlTest } from './types';

export interface SqlRunRequest {
  wasmUrl: string;
  query: string;
  tables: SqlTable[];
  ordered?: boolean;
  tests: Array<SqlTest & { index: number }>;
}

const ctx = self as unknown as { postMessage(m: unknown): void; onmessage: ((e: MessageEvent<SqlRunRequest>) => void) | null };

ctx.onmessage = async (e) => {
  const { wasmUrl, query, tables, ordered, tests } = e.data;
  let SQL: Awaited<ReturnType<typeof initSqlJs>>;
  try {
    SQL = await initSqlJs({ locateFile: () => wasmUrl });
  } catch (err) {
    ctx.postMessage({ type: 'error', error: `Couldn't start SQLite: ${err instanceof Error ? err.message : String(err)}` });
    return;
  }
  for (const t of tests) {
    const started = performance.now();
    const db = new SQL.Database();
    const base = { index: t.index, args: [], expected: t.expected, hidden: t.hidden, logs: [] as string[] };
    try {
      db.exec(setupSql(tables, t.data));
      const actual = runQuery(db, query);
      ctx.postMessage({ type: 'result', result: { ...base, actual, passed: sameRows(actual, t.expected, ordered), ms: performance.now() - started } });
    } catch (err) {
      ctx.postMessage({ type: 'result', result: { ...base, passed: false, error: err instanceof Error ? err.message : String(err), ms: performance.now() - started } });
    } finally {
      db.close();
    }
  }
  ctx.postMessage({ type: 'done' });
};
