CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  email_verified_at INTEGER,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_token_hash TEXT NOT NULL UNIQUE,
  jkt TEXT NOT NULL,
  ip TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  last_used_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_expires ON sessions(expires_at);

CREATE TABLE email_otps (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL COLLATE NOCASE,
  purpose TEXT NOT NULL CHECK (purpose IN ('register', 'login', 'reset_password', 'takedown')),
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  ip TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_email_otps_lookup ON email_otps(email, purpose, created_at DESC);
CREATE INDEX idx_email_otps_expires ON email_otps(expires_at);

CREATE TABLE api_keys (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  last_used_at INTEGER,
  revoked_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_api_keys_user ON api_keys(user_id, created_at DESC);

CREATE TABLE rate_limits (
  key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX idx_rate_limits_expires ON rate_limits(expires_at);

CREATE TABLE phones (
  id INTEGER PRIMARY KEY,
  e164 TEXT NOT NULL UNIQUE,
  country TEXT NOT NULL,
  national TEXT NOT NULL,
  carrier TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'locked', 'takedown')),
  comment_count INTEGER NOT NULL DEFAULT 0,
  report_count INTEGER NOT NULL DEFAULT 0,
  risk_score INTEGER NOT NULL DEFAULT 0 CHECK (risk_score BETWEEN 0 AND 100),
  top_category TEXT,
  category_counts TEXT NOT NULL DEFAULT '{}',
  view_count INTEGER NOT NULL DEFAULT 0,
  first_reported_at INTEGER,
  last_reported_at INTEGER,
  takedown_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_phones_latest ON phones(status, last_reported_at DESC);
CREATE INDEX idx_phones_most ON phones(status, report_count DESC);
CREATE INDEX idx_phones_category ON phones(top_category, status, last_reported_at DESC);
CREATE INDEX idx_phones_prefix ON phones(country, national);
CREATE INDEX idx_phones_updated ON phones(updated_at);

CREATE TABLE comments (
  id INTEGER PRIMARY KEY,
  phone_id INTEGER NOT NULL REFERENCES phones(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  api_key_id INTEGER REFERENCES api_keys(id) ON DELETE SET NULL,
  username TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('scam', 'loan', 'ads', 'insurance', 'real_estate', 'debt', 'survey', 'safe', 'other')),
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
CREATE INDEX idx_comments_phone_new ON comments(phone_id, status, created_at DESC);
CREATE INDEX idx_comments_phone_helpful ON comments(phone_id, status, helpful_count DESC);
CREATE INDEX idx_comments_status ON comments(status, created_at DESC);
CREATE INDEX idx_comments_user ON comments(user_id, created_at DESC);
CREATE INDEX idx_comments_footprint ON comments(footprint, created_at DESC);
CREATE INDEX idx_comments_ip ON comments(ip, created_at DESC);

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

CREATE TABLE takedown_requests (
  id INTEGER PRIMARY KEY,
  phone_id INTEGER REFERENCES phones(id) ON DELETE SET NULL,
  e164 TEXT NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_email' CHECK (status IN ('pending_email', 'pending', 'approved', 'rejected')),
  email_verified_at INTEGER,
  admin_note TEXT,
  reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at INTEGER,
  ip TEXT NOT NULL,
  user_agent TEXT NOT NULL DEFAULT '',
  device_id TEXT,
  country TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_takedown_status ON takedown_requests(status, created_at DESC);
CREATE INDEX idx_takedown_e164 ON takedown_requests(e164);
