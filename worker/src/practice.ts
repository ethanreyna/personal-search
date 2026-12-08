// Practice storage: submitted solutions per account. Code runs in the browser;
// the server only keeps the record.

export interface Attempt {
  id: string;
  problemId: string;
  language: string;
  code: string;
  passed: boolean;
  testsPassed: number;
  testsTotal: number;
  ms: number | null;
  createdAt: string;
}

const LANGUAGES = ['javascript', 'typescript', 'python', 'sql'];

export function cleanAttempt(raw: unknown): Omit<Attempt, 'id' | 'createdAt'> | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const problemId = typeof r.problemId === 'string' ? r.problemId.trim().slice(0, 120) : '';
  const language = typeof r.language === 'string' && LANGUAGES.includes(r.language) ? r.language : '';
  const code = typeof r.code === 'string' ? r.code.slice(0, 50_000) : '';
  const total = Math.max(0, Math.min(500, Math.floor(Number(r.testsTotal) || 0)));
  const passedCount = Math.max(0, Math.min(total, Math.floor(Number(r.testsPassed) || 0)));
  if (!problemId || !language || !code.trim() || !total) return null;
  const ms = Number(r.ms);
  return { problemId, language, code, passed: passedCount === total, testsPassed: passedCount, testsTotal: total, ms: Number.isFinite(ms) ? ms : null };
}

export async function saveAttempt(db: D1Database, userId: number, a: Omit<Attempt, 'id' | 'createdAt'>): Promise<Attempt> {
  const id = crypto.randomUUID();
  const row = await db
    .prepare(
      `INSERT INTO practice_attempts (id, user_id, problem_id, language, code, passed, tests_passed, tests_total, ms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING created_at`
    )
    .bind(id, userId, a.problemId, a.language, a.code, a.passed ? 1 : 0, a.testsPassed, a.testsTotal, a.ms)
    .first<{ created_at: string }>();
  return { ...a, id, createdAt: row?.created_at ?? new Date().toISOString() };
}

/** Recent attempts, newest first. Code is included only when asking about one problem. */
export async function listAttempts(db: D1Database, userId: number, problemId?: string): Promise<Attempt[]> {
  const sql = problemId
    ? 'SELECT * FROM practice_attempts WHERE user_id = ? AND problem_id = ? ORDER BY created_at DESC LIMIT 50'
    : `SELECT id, problem_id, language, '' AS code, passed, tests_passed, tests_total, ms, created_at
       FROM practice_attempts WHERE user_id = ? ORDER BY created_at DESC LIMIT 2000`;
  const stmt = problemId ? db.prepare(sql).bind(userId, problemId) : db.prepare(sql).bind(userId);
  const { results } = await stmt.all<any>();
  return results.map((r) => ({
    id: r.id,
    problemId: r.problem_id,
    language: r.language,
    code: r.code,
    passed: !!r.passed,
    testsPassed: r.tests_passed,
    testsTotal: r.tests_total,
    ms: r.ms,
    createdAt: r.created_at,
  }));
}
