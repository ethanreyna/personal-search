// Claude for Practice: writing new problems and reviewing submitted solutions.
// A generated problem is only a draft here; the browser runs its reference
// solution against its own tests and saves it only if every one passes.
import Anthropic from '@anthropic-ai/sdk';
import type { Env } from './sources/types';

const VALUE_TYPES = ['number', 'number[]', 'number[][]', 'string', 'string[]', 'string[][]', 'boolean', 'tree', 'list', 'object'];
const COLUMN_TYPES = ['INTEGER', 'REAL', 'TEXT'];

const FUNCTION_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'prompt', 'fn', 'params', 'returns', 'compare', 'tests', 'hints', 'solution'],
  properties: {
    title: { type: 'string' },
    prompt: { type: 'string' },
    fn: { type: 'string' },
    params: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'type'],
        properties: { name: { type: 'string' }, type: { type: 'string', enum: VALUE_TYPES } },
      },
    },
    returns: { type: 'string', enum: VALUE_TYPES },
    compare: { type: 'string', enum: ['exact', 'unordered', 'groups'] },
    tests: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['args_json', 'expected_json', 'hidden'],
        properties: { args_json: { type: 'string' }, expected_json: { type: 'string' }, hidden: { type: 'boolean' } },
      },
    },
    hints: { type: 'array', items: { type: 'string' } },
    solution: { type: 'string' },
  },
};

const SQL_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'prompt', 'tables', 'ordered', 'tests', 'hints', 'solution'],
  properties: {
    title: { type: 'string' },
    prompt: { type: 'string' },
    tables: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'columns'],
        properties: {
          name: { type: 'string' },
          columns: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['name', 'type'],
              properties: { name: { type: 'string' }, type: { type: 'string', enum: COLUMN_TYPES } },
            },
          },
        },
      },
    },
    ordered: { type: 'boolean' },
    tests: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['data_json', 'expected_columns', 'expected_rows_json', 'hidden'],
        properties: {
          data_json: { type: 'string' },
          expected_columns: { type: 'array', items: { type: 'string' } },
          expected_rows_json: { type: 'string' },
          hidden: { type: 'boolean' },
        },
      },
    },
    hints: { type: 'array', items: { type: 'string' } },
    solution: { type: 'string' },
  },
};

const STYLE = `Write the prompt as plain text: blank lines between paragraphs, lines starting with "- " for bullets, \`backticks\` around identifiers and literal values. No markdown headings, no bold. Don't include examples in the prompt; the page shows the visible tests as examples.

Write an original problem in your own words. Don't copy or lightly reword a well-known problem from LeetCode or similar sites, and don't use their titles.

Tests: 6 to 8 in total. The first 2 or 3 are visible (hidden: false) and show typical cases. The rest are hidden and cover edge cases: empty input, a single element, duplicates, negatives, the largest sensible size. The expected value of every test must be exactly what the reference solution returns for it: trace the solution on each test carefully before writing the expected value.

Hints: 2 or 3, from a gentle nudge to the key idea. Never the full solution.`;

const FUNCTION_SYSTEM = `You write coding practice problems for a software engineer preparing for interviews. Each problem asks for one function that tests call with arguments.

${STYLE}

The function:
- \`fn\` is a camelCase JavaScript identifier. Parameter names are camelCase too.
- Parameter and return types are limited to: number, number[], number[][], string, string[], string[][], boolean, tree, list, object.
- \`tree\` values are binary trees given in level order with null for gaps, like [3, 9, 20, null, null, 15, 7]. The solution receives a TreeNode { val, left, right } (or null). A returned tree is compared in the same level-order form.
- \`list\` values are linked lists given as arrays like [1, 2, 3]. The solution receives a ListNode { val, next } (or null). Both classes are predefined; don't declare them.
- \`object\` is a plain JSON object.
- If more than one answer could be right, either define a unique answer in the prompt (say how to break ties) or set compare to "unordered" (order of the top-level array doesn't matter) or "groups" (order inside and outside nested arrays doesn't matter). Otherwise use "exact".
- Avoid floating-point results unless rounded in the prompt.

args_json is a JSON array with one entry per parameter, in order. expected_json is the JSON return value.

The solution is plain modern JavaScript defining \`function <fn>(...)\` with no imports, no TypeScript, and no console output. It must be efficient enough to finish every test well within a second.`;

const SQL_SYSTEM = `You write SQL practice problems for a software engineer preparing for interviews. Each problem asks for one query, run in SQLite, against small tables.

${STYLE}

The tables:
- 1 to 3 tables with short snake_case names and columns of type INTEGER, REAL or TEXT. Dates are TEXT in YYYY-MM-DD form.
- data_json is a JSON object mapping each table name to an array of rows; each row is an array of values in column order (null allowed).
- expected_columns are the column names the query should return; expected_rows_json is a JSON array of result rows.
- Set ordered to true only when the prompt asks for a specific order, and then the solution must have that ORDER BY.
- Name every output column in the prompt.

The solution is one SQLite query (window functions and CTEs are fine).`;

export interface GenerateRequest {
  kind: 'function' | 'sql';
  topic: string;
  difficulty: 'easy' | 'medium' | 'hard';
  focus?: string;
  /** Titles already in the set, so the new one is different. */
  avoid?: string[];
  /** When a previous draft failed its own tests. */
  previousFailure?: string;
}

function textOf(response: Anthropic.Beta.BetaMessage): string {
  if (response.stop_reason === 'refusal') throw new Error('The model declined this one; try another topic');
  if (response.stop_reason === 'max_tokens') throw new Error('The response was cut off; try again');
  return response.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('');
}

const parse = (s: string, what: string) => {
  try {
    return JSON.parse(s);
  } catch {
    throw new Error(`The generated problem had unreadable ${what}; try again`);
  }
};

/** Asks Claude for a new problem. Returns it in the same shape as the built-in problems, with a fresh id. */
export async function generateProblem(env: Env, req: GenerateRequest): Promise<Record<string, unknown>> {
  if (!env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const sql = req.kind === 'sql';

  const user = [
    `Topic: ${req.topic}`,
    `Difficulty: ${req.difficulty}`,
    req.focus ? `Focus on: ${req.focus}` : '',
    req.avoid?.length ? `Don't repeat any of these existing problems:\n${req.avoid.map((t) => `- ${t}`).join('\n')}` : '',
    req.previousFailure ? `A previous draft was rejected because its reference solution failed its own tests:\n${req.previousFailure}\nWrite a different problem and check every expected value.` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const response = await client.beta.messages.create({
    model: 'claude-opus-5-5',
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: (sql ? SQL_SCHEMA : FUNCTION_SCHEMA) as any } },
    system: sql ? SQL_SYSTEM : FUNCTION_SYSTEM,
    messages: [{ role: 'user', content: user }],
  });
  const out = parse(textOf(response), 'output');

  const base = {
    id: `gen-${crypto.randomUUID()}`,
    title: String(out.title).slice(0, 120),
    topic: req.topic,
    difficulty: req.difficulty,
    prompt: String(out.prompt).slice(0, 6000),
    hints: (out.hints ?? []).map(String).slice(0, 5),
    solution: String(out.solution).slice(0, 20000),
  };
  if (sql) {
    const tests = (out.tests ?? []).map((t: any) => ({
      data: parse(t.data_json, 'table data'),
      expected: { columns: t.expected_columns ?? [], rows: parse(t.expected_rows_json, 'expected rows') },
      hidden: !!t.hidden,
    }));
    if (tests.length < 2 || !tests.some((t: any) => !t.hidden)) throw new Error('The generated problem had too few tests; try again');
    return { ...base, kind: 'sql', tables: out.tables, ordered: !!out.ordered, tests };
  }
  const tests = (out.tests ?? []).map((t: any) => ({ args: parse(t.args_json, 'test arguments'), expected: parse(t.expected_json, 'expected values'), hidden: !!t.hidden }));
  if (!/^[A-Za-z_$][\w$]*$/.test(out.fn)) throw new Error('The generated problem had an invalid function name; try again');
  if (tests.length < 2 || !tests.some((t: any) => !t.hidden)) throw new Error('The generated problem had too few tests; try again');
  if (tests.some((t: any) => !Array.isArray(t.args) || t.args.length !== out.params.length)) throw new Error('The generated tests don\'t match the parameters; try again');
  return { ...base, kind: 'function', fn: out.fn, params: out.params, returns: out.returns, compare: out.compare, tests };
}

const REVIEW_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['verdict', 'summary', 'time_complexity', 'space_complexity', 'issues', 'improvements', 'next_hint'],
  properties: {
    verdict: { type: 'string', enum: ['correct', 'partly', 'incorrect'] },
    summary: { type: 'string' },
    time_complexity: { type: 'string' },
    space_complexity: { type: 'string' },
    issues: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['line', 'note'],
        properties: { line: { type: 'string' }, note: { type: 'string' } },
      },
    },
    improvements: { type: 'array', items: { type: 'string' } },
    next_hint: { type: 'string' },
  },
};

const REVIEW_SYSTEM = `You review a solution to a coding practice problem the way a helpful interviewer would after a practice round.

- verdict: "correct" if it's right for all inputs the problem allows, "partly" if it works for some, "incorrect" otherwise. The test results are evidence, not the whole story: point out cases the tests miss.
- summary: two or three sentences, direct, on what the code does and how it holds up.
- time_complexity and space_complexity: big-O with a few words on why, for SQL describe the work instead (e.g. "one pass with a hash aggregate").
- issues: concrete bugs or risks, each tied to a line number (as a string) when there is one, else "". Empty when there are none.
- improvements: up to three specific ways to make it cleaner, faster or more idiomatic for the language, and what an interviewer would want to hear about trade-offs. Empty if it's already good.
- next_hint: if it doesn't fully work, one hint that points at the problem without giving the fix away. Otherwise "".

Never write out a complete corrected solution. Short code fragments (one or two lines) are fine when they make a point clearer. Plain text, no markdown headings or bold.`;

export interface Review {
  verdict: 'correct' | 'partly' | 'incorrect';
  summary: string;
  timeComplexity: string;
  spaceComplexity: string;
  issues: Array<{ line: string; note: string }>;
  improvements: string[];
  nextHint: string;
}

export async function reviewAttempt(
  env: Env,
  input: { title: string; prompt: string; language: string; code: string; passed: number; total: number; failures: unknown[] }
): Promise<Review> {
  if (!env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const numbered = input.code
    .split('\n')
    .map((l, i) => `${String(i + 1).padStart(3)}  ${l}`)
    .join('\n');
  const user = [
    `Problem: ${input.title}`,
    input.prompt,
    '',
    `Language: ${input.language}`,
    `Tests passed: ${input.passed} of ${input.total}`,
    input.failures.length ? `Some failing tests (JSON):\n${JSON.stringify(input.failures, null, 1).slice(0, 4000)}` : '',
    '',
    'Code, with line numbers:',
    numbered.slice(0, 30000),
  ].join('\n');

  const response = await client.beta.messages.create({
    model: 'claude-opus-5-5',
    max_tokens: 8000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: { type: 'json_schema', schema: REVIEW_SCHEMA as any } },
    system: REVIEW_SYSTEM,
    messages: [{ role: 'user', content: user }],
  });
  const out = parse(textOf(response), 'review');
  return {
    verdict: out.verdict,
    summary: out.summary,
    timeComplexity: out.time_complexity,
    spaceComplexity: out.space_complexity,
    issues: out.issues ?? [],
    improvements: out.improvements ?? [],
    nextHint: out.next_hint ?? '',
  };
}
