-- TWC work search log: one row per work search activity, plus an address
-- book of employers and per-account log settings. Only the extracted rows are
-- stored here; email contents are parsed in the browser and never uploaded.

CREATE TABLE work_activities (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,                 -- ISO date of the activity
  employer TEXT NOT NULL DEFAULT '',
  employer_address TEXT,
  employer_website TEXT,
  contact_person TEXT,
  job_title TEXT NOT NULL DEFAULT '',
  method TEXT NOT NULL DEFAULT 'online',
  result TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'manual', -- email-import | manual | listing
  source_message_ids TEXT NOT NULL DEFAULT '[]', -- JSON array of Message-IDs
  evidence TEXT,                      -- sender and subject that matched, for review
  confidence REAL,
  status TEXT NOT NULL DEFAULT 'confirmed', -- needs-review | confirmed | rejected
  listing_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_work_activities_user_date ON work_activities(user_id, date);

CREATE TABLE work_companies (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name_key TEXT NOT NULL,             -- normalized name, for matching
  name TEXT NOT NULL,
  address TEXT,
  website TEXT,
  PRIMARY KEY (user_id, name_key)
);

ALTER TABLE users ADD COLUMN work_log_json TEXT;
