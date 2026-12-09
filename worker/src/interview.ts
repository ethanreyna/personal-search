// Interview prep storage: question sets per job and the answers typed against them.
import type { Feedback, QuestionSet } from './interview-ai';

export interface SetSummary {
  id: string;
  listingId: string | null;
  title: string;
  company: string;
  createdAt: string;
  questions: number;
  answered: number;
  avgScore: number | null;
}

export interface Answer {
  id: string;
  questionId: string;
  question: string;
  answer: string;
  mode: 'practice' | 'mock';
  seconds: number | null;
  feedback: Feedback | null;
  createdAt: string;
}

export async function listSets(db: D1Database, userId: number): Promise<SetSummary[]> {
  const { results } = await db
    .prepare(
      `SELECT s.id, s.listing_id, s.title, s.company, s.created_at, json_array_length(s.set_json, '$.questions') AS questions,
         (SELECT COUNT(DISTINCT a.question_id) FROM interview_answers a WHERE a.set_id = s.id AND a.user_id = s.user_id) AS answered,
         (SELECT AVG(json_extract(a.feedback_json, '$.score')) FROM interview_answers a WHERE a.set_id = s.id AND a.user_id = s.user_id AND a.feedback_json IS NOT NULL) AS avg_score
       FROM interview_sets s WHERE s.user_id = ? ORDER BY s.created_at DESC LIMIT 200`
    )
    .bind(userId)
    .all<any>();
  return results.map((r) => ({
    id: r.id,
    listingId: r.listing_id,
    title: r.title,
    company: r.company,
    createdAt: r.created_at,
    questions: r.questions ?? 0,
    answered: r.answered ?? 0,
    avgScore: r.avg_score == null ? null : Math.round(r.avg_score * 10) / 10,
  }));
}

export interface SetRow {
  id: string;
  listingId: string | null;
  title: string;
  company: string;
  description: string;
  createdAt: string;
  set: QuestionSet;
}

export async function getSet(db: D1Database, userId: number, id: string): Promise<SetRow | null> {
  const r = await db.prepare('SELECT * FROM interview_sets WHERE id = ? AND user_id = ?').bind(id, userId).first<any>();
  return r
    ? { id: r.id, listingId: r.listing_id, title: r.title, company: r.company, description: r.description, createdAt: r.created_at, set: JSON.parse(r.set_json) }
    : null;
}

/** The newest set made from this listing, if any. */
export async function setForListing(db: D1Database, userId: number, listingId: string): Promise<string | null> {
  const r = await db
    .prepare('SELECT id FROM interview_sets WHERE user_id = ? AND listing_id = ? ORDER BY created_at DESC LIMIT 1')
    .bind(userId, listingId)
    .first<{ id: string }>();
  return r?.id ?? null;
}

export async function saveSet(
  db: D1Database,
  userId: number,
  s: { listingId: string | null; title: string; company: string; description: string; set: QuestionSet }
): Promise<string> {
  const id = crypto.randomUUID();
  await db
    .prepare('INSERT INTO interview_sets (id, user_id, listing_id, title, company, description, set_json) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(id, userId, s.listingId, s.title.slice(0, 200), s.company.slice(0, 200), s.description.slice(0, 20000), JSON.stringify(s.set))
    .run();
  return id;
}

export async function deleteSet(db: D1Database, userId: number, id: string): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM interview_answers WHERE set_id = ? AND user_id = ?').bind(id, userId),
    db.prepare('DELETE FROM interview_sets WHERE id = ? AND user_id = ?').bind(id, userId),
  ]);
}

export async function listAnswers(db: D1Database, userId: number, setId: string): Promise<Answer[]> {
  const { results } = await db
    .prepare('SELECT * FROM interview_answers WHERE user_id = ? AND set_id = ? ORDER BY created_at DESC LIMIT 500')
    .bind(userId, setId)
    .all<any>();
  return results.map(toAnswer);
}

function toAnswer(r: any): Answer {
  return {
    id: r.id,
    questionId: r.question_id,
    question: r.question,
    answer: r.answer,
    mode: r.mode === 'mock' ? 'mock' : 'practice',
    seconds: r.seconds,
    feedback: r.feedback_json ? JSON.parse(r.feedback_json) : null,
    createdAt: r.created_at,
  };
}

export async function saveAnswer(
  db: D1Database,
  userId: number,
  setId: string,
  a: { questionId: string; question: string; answer: string; mode: 'practice' | 'mock'; seconds: number | null }
): Promise<Answer> {
  const id = crypto.randomUUID();
  const row = await db
    .prepare(
      `INSERT INTO interview_answers (id, user_id, set_id, question_id, question, answer, mode, seconds)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`
    )
    .bind(id, userId, setId, a.questionId.slice(0, 40), a.question.slice(0, 1000), a.answer.slice(0, 20000), a.mode, a.seconds)
    .first<any>();
  return toAnswer(row);
}

export async function getAnswer(db: D1Database, userId: number, id: string): Promise<(Answer & { setId: string }) | null> {
  const r = await db.prepare('SELECT * FROM interview_answers WHERE id = ? AND user_id = ?').bind(id, userId).first<any>();
  return r ? { ...toAnswer(r), setId: r.set_id } : null;
}

export async function saveFeedback(db: D1Database, userId: number, id: string, feedback: Feedback): Promise<void> {
  await db.prepare('UPDATE interview_answers SET feedback_json = ? WHERE id = ? AND user_id = ?').bind(JSON.stringify(feedback), id, userId).run();
}

export async function deleteAnswer(db: D1Database, userId: number, id: string): Promise<void> {
  await db.prepare('DELETE FROM interview_answers WHERE id = ? AND user_id = ?').bind(id, userId).run();
}
