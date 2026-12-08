ALTER TABLE accounts ADD COLUMN name TEXT
  CHECK (name IS NULL OR (name = trim(name) AND length(name) BETWEEN 1 AND 100));

CREATE TABLE user_preferences (
  user_id TEXT PRIMARY KEY NOT NULL,
  theme TEXT NOT NULL CHECK (theme IN ('ledger', 'atlantic', 'bento', 'casa', 'dark')),
  locale TEXT NOT NULL CHECK (length(trim(locale)) > 0),
  date_format TEXT NOT NULL CHECK (length(trim(date_format)) > 0),
  time_zone TEXT NOT NULL CHECK (length(trim(time_zone)) > 0),
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT
);
