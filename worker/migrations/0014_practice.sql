-- Practice: each submitted solution. Problems in the built-in set live in the
-- client bundle; problem_id refers to those (and later to generated ones).
CREATE TABLE practice_attempts (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  problem_id TEXT NOT NULL,
  language TEXT NOT NULL,
  code TEXT NOT NULL,
  passed INTEGER NOT NULL,            -- 1 when every test passed
  tests_passed INTEGER NOT NULL,
  tests_total INTEGER NOT NULL,
  ms REAL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_practice_attempts_user ON practice_attempts(user_id, created_at);
