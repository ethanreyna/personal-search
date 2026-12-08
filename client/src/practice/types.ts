export type Difficulty = 'easy' | 'medium' | 'hard';
export type Language = 'javascript' | 'typescript' | 'python' | 'sql';

/** How arguments and return values are passed. `tree` and `list` are given as arrays and turned into nodes. */
export type ValueType =
  | 'number'
  | 'number[]'
  | 'number[][]'
  | 'string'
  | 'string[]'
  | 'string[][]'
  | 'boolean'
  | 'tree'
  | 'list'
  | 'object';

/** exact: deep equal. unordered: top-level order doesn't matter. groups: neither outer nor inner order matters. */
export type Compare = 'exact' | 'unordered' | 'groups';

export interface TestCase {
  args: unknown[];
  expected: unknown;
  /** Hidden tests only run on Submit. */
  hidden?: boolean;
}

interface ProblemBase {
  id: string;
  title: string;
  topic: string;
  difficulty: Difficulty;
  /** Plain text; blank lines split paragraphs, lines starting with "- " are bullets, `backticks` are code. */
  prompt: string;
  hints: string[];
}

/** Write a function; tests call it with arguments. */
export interface FunctionProblem extends ProblemBase {
  kind?: 'function';
  fn: string;
  params: Array<{ name: string; type: ValueType }>;
  returns: ValueType;
  compare?: Compare;
  tests: TestCase[];
  /** Reference solution in JavaScript. */
  solution: string;
}

export type SqlValue = string | number | null;

export interface SqlTable {
  name: string;
  columns: Array<{ name: string; type: 'INTEGER' | 'REAL' | 'TEXT' }>;
}

export interface SqlResult {
  columns: string[];
  rows: SqlValue[][];
}

export interface SqlTest {
  /** Rows per table name, in column order. */
  data: Record<string, SqlValue[][]>;
  expected: SqlResult;
  hidden?: boolean;
}

/** Write one query; tests run it against different data. */
export interface SqlProblem extends ProblemBase {
  kind: 'sql';
  tables: SqlTable[];
  /** Whether row order is part of the answer (the prompt asks for an ORDER BY). */
  ordered?: boolean;
  tests: SqlTest[];
  solution: string;
}

export type Problem = FunctionProblem | SqlProblem;

export const isSql = (p: Problem): p is SqlProblem => p.kind === 'sql';

export interface TestResult {
  index: number;
  passed: boolean;
  /** Function problems: the arguments. SQL problems: empty. */
  args: unknown[];
  expected: unknown;
  actual?: unknown;
  error?: string;
  logs: string[];
  ms: number;
  hidden?: boolean;
}

export interface RunOutcome {
  results: TestResult[];
  /** An error before any test ran: syntax error, missing function, timeout. */
  error?: string;
  timedOut?: boolean;
  ms: number;
}
