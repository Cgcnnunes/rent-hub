-- An expense of a property. The expense date is the date the landlord gives it. It is
-- not a payment date and not the date the row was written. Amounts are whole cents in EUR.
-- The request key lets a repeated request record the expense only once.
CREATE TABLE expenses (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  account_id TEXT NOT NULL,
  property_id TEXT NOT NULL,
  category TEXT NOT NULL
    CHECK (category IN ('maintenance', 'utilities', 'insurance', 'condominium', 'taxes', 'other')),
  expense_date TEXT NOT NULL CHECK (expense_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  amount INTEGER NOT NULL CHECK (amount BETWEEN 1 AND 100000000),
  description TEXT CHECK (description IS NULL OR length(description) BETWEEN 1 AND 500),
  request_key TEXT CHECK (request_key IS NULL OR length(request_key) BETWEEN 16 AND 128),
  request_fingerprint TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  CHECK ((request_key IS NULL) = (request_fingerprint IS NULL)),
  UNIQUE (account_id, id),
  FOREIGN KEY (account_id, property_id) REFERENCES properties(account_id, id) ON DELETE RESTRICT
);

CREATE INDEX expenses_property_idx ON expenses(account_id, property_id, expense_date);

CREATE INDEX expenses_date_idx ON expenses(account_id, expense_date);

CREATE UNIQUE INDEX expenses_request_key_idx
  ON expenses(account_id, request_key) WHERE request_key IS NOT NULL;

-- Documents can now belong to an expense. SQLite cannot change a CHECK, so the table is
-- rebuilt with the same columns and rows.
CREATE TABLE documents_rebuilt (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  account_id TEXT NOT NULL,
  record_type TEXT NOT NULL CHECK (record_type IN ('contract', 'expense', 'property', 'tenant')),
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

INSERT INTO documents_rebuilt
  (id, account_id, record_type, record_id, name, media_type, size_bytes, storage_key,
   scanned_at, uploaded_by_user_id, created_at, updated_at, deleted_at)
SELECT id, account_id, record_type, record_id, name, media_type, size_bytes, storage_key,
  scanned_at, uploaded_by_user_id, created_at, updated_at, deleted_at
FROM documents;

DROP TABLE documents;

ALTER TABLE documents_rebuilt RENAME TO documents;

CREATE INDEX documents_record_idx ON documents(account_id, record_type, record_id);
