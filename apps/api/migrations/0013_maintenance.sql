-- A maintenance request or activity of a property. The three dates are the ones the landlord
-- gives. The completion date exists exactly while the status is completed. The estimate is
-- whole cents in EUR and is not an expense.
CREATE TABLE maintenance (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  account_id TEXT NOT NULL,
  property_id TEXT NOT NULL,
  title TEXT NOT NULL CHECK (title = trim(title) AND length(title) BETWEEN 1 AND 120),
  description TEXT CHECK (description IS NULL OR length(description) BETWEEN 1 AND 2000),
  status TEXT NOT NULL CHECK (status IN ('open', 'in_progress', 'completed', 'cancelled')),
  reported_date TEXT NOT NULL
    CHECK (reported_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  planned_date TEXT CHECK (
    planned_date IS NULL
    OR (planned_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
      AND planned_date >= reported_date)
  ),
  completed_date TEXT CHECK (
    completed_date IS NULL
    OR (completed_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
      AND completed_date >= reported_date)
  ),
  estimated_amount INTEGER
    CHECK (estimated_amount IS NULL OR estimated_amount BETWEEN 1 AND 100000000),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  CHECK ((status = 'completed') = (completed_date IS NOT NULL)),
  UNIQUE (account_id, id),
  FOREIGN KEY (account_id, property_id) REFERENCES properties(account_id, id) ON DELETE RESTRICT
);

CREATE INDEX maintenance_property_idx ON maintenance(account_id, property_id, reported_date);

CREATE INDEX maintenance_status_idx ON maintenance(account_id, status);

-- The expenses that are the actual costs of a maintenance record. An expense belongs to at
-- most one record, which the primary key ensures. A link goes away with either side when that
-- side is purged, and a deleted side only hides it.
CREATE TABLE maintenance_expenses (
  account_id TEXT NOT NULL,
  maintenance_id TEXT NOT NULL,
  expense_id TEXT NOT NULL,
  linked_at TEXT NOT NULL,
  PRIMARY KEY (account_id, expense_id),
  FOREIGN KEY (account_id, maintenance_id) REFERENCES maintenance(account_id, id) ON DELETE CASCADE,
  FOREIGN KEY (account_id, expense_id) REFERENCES expenses(account_id, id) ON DELETE CASCADE
);

CREATE INDEX maintenance_expenses_record_idx
  ON maintenance_expenses(account_id, maintenance_id);

-- Documents can now belong to a maintenance record. SQLite cannot change a CHECK, so the
-- table is rebuilt with the same columns and rows.
CREATE TABLE documents_rebuilt (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  account_id TEXT NOT NULL,
  record_type TEXT NOT NULL
    CHECK (record_type IN ('contract', 'expense', 'maintenance', 'property', 'tenant')),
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
