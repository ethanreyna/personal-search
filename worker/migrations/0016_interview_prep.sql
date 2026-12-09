-- Interview prep: question sets Claude writes for a job (from a listing, a
-- pasted description, or just a title and company) and the answers typed in
-- practice, each with Claude's feedback.
CREATE TABLE interview_sets (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  listing_id TEXT,                    -- set when made from a listing
  title TEXT NOT NULL,
  company TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '', -- kept so the set outlives the listing
  set_json TEXT NOT NULL,             -- questions, topics to brush up on, questions to ask
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_interview_sets_user ON interview_sets(user_id, created_at);

CREATE TABLE interview_answers (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  set_id TEXT NOT NULL REFERENCES interview_sets(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL,
  question TEXT NOT NULL,             -- the text asked, since follow-ups aren't in the set
  answer TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'practice', -- practice | mock
  seconds INTEGER,
  feedback_json TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_interview_answers_set ON interview_answers(user_id, set_id, created_at);
