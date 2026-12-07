CREATE TABLE user_credentials (
  user_id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL UNIQUE CHECK (email = lower(trim(email)) AND length(email) BETWEEN 3 AND 254),
  password_hash TEXT NOT NULL CHECK (length(password_hash) > 0),
  email_verified_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  token_hash TEXT NOT NULL UNIQUE CHECK (length(token_hash) > 0),
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_used_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES user_credentials(user_id) ON DELETE RESTRICT
);

CREATE INDEX sessions_user_id_idx ON sessions(user_id);

CREATE TABLE auth_challenges (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  token_hash TEXT NOT NULL UNIQUE CHECK (length(token_hash) > 0),
  user_id TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('email_verification', 'password_reset')),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES user_credentials(user_id) ON DELETE RESTRICT
);

CREATE INDEX auth_challenges_user_id_purpose_idx ON auth_challenges(user_id, purpose);

CREATE TABLE rate_limits (
  key TEXT NOT NULL CHECK (length(key) > 0),
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL CHECK (count > 0),
  PRIMARY KEY (key, window_start)
);

CREATE INDEX rate_limits_window_start_idx ON rate_limits(window_start);
