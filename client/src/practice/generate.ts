// Asks Claude for a new problem, runs its reference solution against its own
// tests here in the browser, and saves it only if every test passes. A draft
// that fails is retried once with the failure described.
import { api } from '../api';
import { runCode } from './run';
import type { Difficulty, Problem, RunOutcome } from './types';
import { isSql } from './types';

export interface GenerateOptions {
  kind: 'function' | 'sql';
  topic: string;
  difficulty: Difficulty;
  focus?: string;
  avoid: string[];
}

export type GenerateStage = 'writing' | 'checking' | 'retrying' | 'saving';

function describeFailure(out: RunOutcome): string | null {
  if (out.error) return out.error;
  const bad = out.results.filter((r) => !r.passed).slice(0, 3);
  if (!bad.length) return null;
  return bad
    .map((r) => `Test ${r.index + 1}: expected ${JSON.stringify(r.expected)}, the solution returned ${r.error ?? JSON.stringify(r.actual)}`)
    .join('\n');
}

export async function generateProblem(opts: GenerateOptions, onStage: (s: GenerateStage) => void): Promise<Problem> {
  let previousFailure: string | undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    onStage(attempt ? 'retrying' : 'writing');
    const problem = await api<Problem>('/api/practice/problems/generate', { body: { ...opts, previousFailure } });
    onStage('checking');
    const out = await runCode(problem, problem.solution, isSql(problem) ? 'sql' : 'javascript', 'all');
    const failure = describeFailure(out) ?? (out.results.length === problem.tests.length ? null : 'Not every test ran');
    if (!failure) {
      onStage('saving');
      await api('/api/practice/problems', { body: problem });
      return problem;
    }
    previousFailure = `"${problem.title}": ${failure}`;
  }
  throw new Error(`Claude's drafts didn't pass their own tests (${previousFailure}). Try again or pick another topic.`);
}
