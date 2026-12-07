CREATE TABLE invitations (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  account_id TEXT NOT NULL,
  email TEXT NOT NULL CHECK (email = lower(trim(email)) AND length(email) BETWEEN 3 AND 254),
  token_hash TEXT NOT NULL UNIQUE CHECK (length(token_hash) > 0),
  invited_by_user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  UNIQUE (account_id, email),
  FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE RESTRICT,
  FOREIGN KEY (invited_by_user_id) REFERENCES users(id) ON DELETE RESTRICT
);

CREATE TABLE invitation_area_access (
  invitation_id TEXT NOT NULL,
  area TEXT NOT NULL CHECK (length(trim(area)) > 0),
  access_level TEXT NOT NULL CHECK (access_level IN ('no_access', 'viewer', 'editor')),
  PRIMARY KEY (invitation_id, area),
  FOREIGN KEY (invitation_id) REFERENCES invitations(id) ON DELETE RESTRICT
);
