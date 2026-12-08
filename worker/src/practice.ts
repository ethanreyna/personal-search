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
  review?: unknown;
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
    : `SELECT id, problem_id, language, '' AS code, passed, tests_passed, tests_total, ms, created_at, NULL AS review_json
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
    review: r.review_json ? JSON.parse(r.review_json) : undefined,
  }));
}

export async function getAttemptCode(db: D1Database, userId: number, id: string): Promise<{ code: string; language: string; problemId: string } | null> {
  const r = await db
    .prepare('SELECT code, language, problem_id FROM practice_attempts WHERE id = ? AND user_id = ?')
    .bind(id, userId)
    .first<{ code: string; language: string; problem_id: string }>();
  return r ? { code: r.code, language: r.language, problemId: r.problem_id } : null;
}

export async function saveReview(db: D1Database, userId: number, id: string, review: unknown): Promise<void> {
  await db.prepare('UPDATE practice_attempts SET review_json = ? WHERE id = ? AND user_id = ?').bind(JSON.stringify(review), id, userId).run();
}

/** Problems generated for this account, oldest first. */
export async function listProblems(db: D1Database, userId: number): Promise<unknown[]> {
  const { results } = await db
    .prepare('SELECT problem_json FROM practice_problems WHERE user_id = ? ORDER BY created_at')
    .bind(userId)
    .all<{ problem_json: string }>();
  return results.map((r) => JSON.parse(r.problem_json));
}

/** Saves a generated problem the browser has checked. Only the fields a problem has are kept. */
export async function saveProblem(db: D1Database, userId: number, raw: any): Promise<void> {
  const id = typeof raw?.id === 'string' && raw.id.startsWith('gen-') ? raw.id.slice(0, 80) : null;
  if (!id || typeof raw.title !== 'string' || !Array.isArray(raw.tests)) throw new Error('Not a generated problem');
  const kind = raw.kind === 'sql' ? 'sql' : 'function';
  const keep = kind === 'sql'
    ? ['id', 'kind', 'title', 'topic', 'difficulty', 'prompt', 'hints', 'tables', 'ordered', 'tests', 'solution']
    : ['id', 'kind', 'title', 'topic', 'difficulty', 'prompt', 'hints', 'fn', 'params', 'returns', 'compare', 'tests', 'solution'];
  const problem = Object.fromEntries(keep.map((k) => [k, raw[k]]));
  const json = JSON.stringify(problem);
  if (json.length > 200_000) throw new Error('Problem too large');
  await db
    .prepare(
      `INSERT INTO practice_problems (id, user_id, kind, topic, difficulty, title, problem_json) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET topic = excluded.topic, difficulty = excluded.difficulty, title = excluded.title, problem_json = excluded.problem_json
       WHERE practice_problems.user_id = excluded.user_id`
    )
    .bind(id, userId, kind, String(raw.topic).slice(0, 60), String(raw.difficulty).slice(0, 10), raw.title.slice(0, 120), json)
    .run();
}

export async function deleteProblem(db: D1Database, userId: number, id: string): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM practice_problems WHERE id = ? AND user_id = ?').bind(id, userId),
    db.prepare('DELETE FROM practice_attempts WHERE problem_id = ? AND user_id = ?').bind(id, userId),
  ]);
}
