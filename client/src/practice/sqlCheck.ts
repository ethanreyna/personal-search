// Shared by the SQL runner and the unit tests: builds each dataset and
// compares a query's rows with the expected ones.
import type { SqlResult, SqlTable, SqlValue } from './types';

const lit = (v: SqlValue) => (v === null ? 'NULL' : typeof v === 'number' ? String(v) : `'${v.replace(/'/g, "''")}'`);

/** CREATE TABLE and INSERT statements for one dataset. */
export function setupSql(tables: SqlTable[], data: Record<string, SqlValue[][]>): string {
  return tables
    .map((t) => {
      const create = `CREATE TABLE ${t.name} (${t.columns.map((c) => `${c.name} ${c.type}`).join(', ')});`;
      const rows = data[t.name] ?? [];
      const insert = rows.length ? `INSERT INTO ${t.name} VALUES ${rows.map((r) => `(${r.map(lit).join(', ')})`).join(', ')};` : '';
      return `${create}\n${insert}`;
    })
    .join('\n');
}

/** The minimal slice of sql.js used here, so tests and the worker can share it. */
export interface SqlDb {
  exec(sql: string): Array<{ columns: string[]; values: unknown[][] }>;
  close(): void;
}

/** Runs the query and returns the rows of the last statement that produced any. */
export function runQuery(db: SqlDb, query: string): SqlResult {
  const out = db.exec(query);
  const last = out[out.length - 1];
  if (!last) return { columns: [], rows: [] };
  return {
    columns: last.columns,
    rows: last.values.map((r) => r.map((v) => (v instanceof Uint8Array ? '[blob]' : (v as SqlValue)))),
  };
}

// Sums and averages come back as floats; compare to the cent.
const norm = (v: SqlValue) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v);
const rowKey = (r: SqlValue[]) => JSON.stringify(r.map(norm));

/** Column names don't matter, the number of columns and the values do. Row order only matters when asked for. */
export function sameRows(actual: SqlResult, expected: SqlResult, ordered = false): boolean {
  if (actual.rows.length !== expected.rows.length) return false;
  if (expected.rows.length && actual.columns.length !== expected.columns.length) return false;
  const a = actual.rows.map(rowKey);
  const e = expected.rows.map(rowKey);
  if (!ordered) {
    a.sort();
    e.sort();
  }
  return a.every((k, i) => k === e[i]);
}
