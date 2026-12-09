-- The record a document belongs to has no foreign key because it can be one of
-- several tables. The API keeps the link valid: it creates and moves a document
-- only onto an existing record, and refuses to delete a record with documents.
CREATE TABLE documents (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  account_id TEXT NOT NULL,
  record_type TEXT NOT NULL CHECK (record_type IN ('contract', 'property', 'tenant')),
  record_id TEXT NOT NULL CHECK (length(trim(record_id)) > 0),
  name TEXT NOT NULL CHECK (name = trim(name) AND length(name) BETWEEN 1 AND 200),
  media_type TEXT NOT NULL CHECK (media_type IN ('application/pdf', 'image/jpeg', 'image/png')),
  size_bytes INTEGER NOT NULL CHECK (size_bytes BETWEEN 1 AND 20971520),
  storage_key TEXT NOT NULL UNIQUE CHECK (length(trim(storage_key)) > 0),
  scanned_at TEXT NOT NULL,
  uploaded_by_user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  UNIQUE (account_id, id),
  FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE RESTRICT,
  FOREIGN KEY (uploaded_by_user_id) REFERENCES users(id) ON DELETE RESTRICT
);

CREATE INDEX documents_record_idx ON documents(account_id, record_type, record_id);
