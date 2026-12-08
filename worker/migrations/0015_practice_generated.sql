-- Problems Claude wrote for an account. They're saved only after the browser
-- has run the reference solution against every test and it passed.
CREATE TABLE practice_problems (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,                 -- function | sql
  topic TEXT NOT NULL,
  difficulty TEXT NOT NULL,
  title TEXT NOT NULL,
  problem_json TEXT NOT NULL,         -- the full problem, same shape as the built-in ones
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_practice_problems_user ON practice_problems(user_id, created_at);

-- Claude's review of a submitted solution.
ALTER TABLE practice_attempts ADD COLUMN review_json TEXT;
