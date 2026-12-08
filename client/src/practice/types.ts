export type Difficulty = 'easy' | 'medium' | 'hard';
export type Language = 'javascript' | 'typescript';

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

export interface Problem {
  id: string;
  title: string;
  topic: string;
  difficulty: Difficulty;
  /** Plain text; blank lines split paragraphs, lines starting with "- " are bullets, `backticks` are code. */
  prompt: string;
  fn: string;
  params: Array<{ name: string; type: ValueType }>;
  returns: ValueType;
  compare?: Compare;
  tests: TestCase[];
  hints: string[];
  /** Reference solution in JavaScript. */
  solution: string;
}

export interface TestResult {
  index: number;
  passed: boolean;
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
