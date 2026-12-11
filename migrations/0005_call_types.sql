PRAGMA defer_foreign_keys = true;

CREATE TABLE call_groups (
  id INTEGER PRIMARY KEY,
  name_vi TEXT NOT NULL,
  name_en TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE call_types (
  key TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  group_id INTEGER NOT NULL REFERENCES call_groups(id),
  name_vi TEXT NOT NULL,
  name_en TEXT NOT NULL,
  weight REAL NOT NULL DEFAULT 0.5 CHECK (weight BETWEEN 0 AND 1),
  needs_detail INTEGER NOT NULL DEFAULT 0 CHECK (needs_detail IN (0, 1)),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_call_types_group ON call_types(group_id, sort_order);

INSERT INTO call_groups (id, name_vi, name_en, sort_order) VALUES
  (1, 'Lừa đảo', 'Fraud', 10),
  (2, 'Tài chính', 'Finance', 20),
  (3, 'Tiếp thị', 'Marketing', 30),
  (4, 'Khác', 'Other', 40);

INSERT INTO call_types (key, slug, group_id, name_vi, name_en, weight, needs_detail, sort_order) VALUES
  ('scam', 'lua-dao', 1, 'Lừa đảo', 'Scam', 1, 0, 10),
  ('debt', 'doi-no', 2, 'Đòi nợ', 'Debt collection', 0.8, 0, 10),
  ('loan', 'vay-tien', 2, 'Vay tiền', 'Loan', 0.7, 0, 20),
  ('insurance', 'bao-hiem', 2, 'Bảo hiểm', 'Insurance', 0.5, 0, 30),
  ('ads', 'quang-cao', 3, 'Quảng cáo', 'Telemarketing', 0.5, 0, 10),
  ('real_estate', 'bat-dong-san', 3, 'Bất động sản', 'Real estate', 0.5, 0, 20),
  ('survey', 'khao-sat', 3, 'Khảo sát', 'Survey', 0.4, 0, 30),
  ('safe', 'an-toan', 4, 'An toàn', 'Safe', 0, 0, 10),
  ('other', 'khac', 4, 'Khác', 'Other', 0.5, 1, 20);

CREATE TABLE comment_votes_old AS SELECT * FROM comment_votes;
CREATE TABLE comment_reports_old AS SELECT * FROM comment_reports;
DROP TABLE comment_votes;
DROP TABLE comment_reports;

CREATE TABLE comments_new (
  id INTEGER PRIMARY KEY,
  phone_id INTEGER NOT NULL REFERENCES phones(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  api_key_id INTEGER REFERENCES api_keys(id) ON DELETE SET NULL,
  username TEXT NOT NULL,
  category TEXT NOT NULL,
  category_detail TEXT,
  content TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'hidden_pending', 'hidden', 'deleted')),
  helpful_count INTEGER NOT NULL DEFAULT 0,
  unhelpful_count INTEGER NOT NULL DEFAULT 0,
  report_count INTEGER NOT NULL DEFAULT 0,
  footprint TEXT NOT NULL,
  ip TEXT NOT NULL,
  user_agent TEXT NOT NULL DEFAULT '',
  browser TEXT,
  browser_version TEXT,
  os TEXT,
  device_id TEXT,
  country TEXT,
  moderated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  moderated_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
INSERT INTO comments_new (id, phone_id, user_id, api_key_id, username, category, content, status, helpful_count, unhelpful_count,
  report_count, footprint, ip, user_agent, browser, browser_version, os, device_id, country, moderated_by, moderated_at, created_at, updated_at)
SELECT id, phone_id, user_id, api_key_id, username, category, content, status, helpful_count, unhelpful_count,
  report_count, footprint, ip, user_agent, browser, browser_version, os, device_id, country, moderated_by, moderated_at, created_at, updated_at
FROM comments;
DROP TABLE comments;
ALTER TABLE comments_new RENAME TO comments;
CREATE INDEX idx_comments_phone_new ON comments(phone_id, status, created_at DESC);
CREATE INDEX idx_comments_phone_helpful ON comments(phone_id, status, helpful_count DESC);
CREATE INDEX idx_comments_status ON comments(status, created_at DESC);
CREATE INDEX idx_comments_user ON comments(user_id, created_at DESC);
CREATE INDEX idx_comments_footprint ON comments(footprint, created_at DESC);
CREATE INDEX idx_comments_ip ON comments(ip, created_at DESC);
CREATE INDEX idx_comments_reported ON comments(report_count DESC, created_at DESC) WHERE report_count > 0;

CREATE TABLE comment_votes (
  comment_id INTEGER NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  footprint TEXT NOT NULL,
  value INTEGER NOT NULL CHECK (value IN (1, -1)),
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  ip TEXT NOT NULL,
  user_agent TEXT NOT NULL DEFAULT '',
  device_id TEXT,
  country TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (comment_id, footprint)
) WITHOUT ROWID;
INSERT INTO comment_votes (comment_id, footprint, value, user_id, ip, user_agent, device_id, country, created_at, updated_at)
SELECT comment_id, footprint, value, user_id, ip, user_agent, device_id, country, created_at, updated_at FROM comment_votes_old;

CREATE TABLE comment_reports (
  id INTEGER PRIMARY KEY,
  comment_id INTEGER NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  footprint TEXT NOT NULL,
  reason TEXT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  ip TEXT NOT NULL,
  user_agent TEXT NOT NULL DEFAULT '',
  device_id TEXT,
  country TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE (comment_id, footprint)
);
INSERT INTO comment_reports (id, comment_id, footprint, reason, user_id, ip, user_agent, device_id, country, created_at)
SELECT id, comment_id, footprint, reason, user_id, ip, user_agent, device_id, country, created_at FROM comment_reports_old;
CREATE INDEX idx_comment_reports_ip ON comment_reports(ip, created_at DESC);

DROP TABLE comment_votes_old;
DROP TABLE comment_reports_old;
