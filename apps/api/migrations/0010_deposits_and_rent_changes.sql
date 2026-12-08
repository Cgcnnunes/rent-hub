-- Deposit money received, returned, and deducted for a contract. It is tracked apart from rent
-- and its balance is computed when read, never stored.
CREATE TABLE deposit_movements (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  account_id TEXT NOT NULL,
  contract_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('received', 'returned', 'deducted')),
  movement_date TEXT NOT NULL CHECK (movement_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  amount INTEGER NOT NULL CHECK (amount BETWEEN 1 AND 100000000),
  explanation TEXT CHECK (explanation IS NULL OR length(explanation) BETWEEN 1 AND 500),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  CHECK (kind <> 'deducted' OR explanation IS NOT NULL),
  UNIQUE (account_id, id),
  FOREIGN KEY (account_id, contract_id) REFERENCES contracts(account_id, id) ON DELETE RESTRICT
);

CREATE INDEX deposit_movements_contract_idx
  ON deposit_movements(account_id, contract_id, movement_date);

-- A later rent amount the landlord proposed for a contract. It changes expected rent only
-- when the landlord applies it.
CREATE TABLE rent_changes (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  account_id TEXT NOT NULL,
  contract_id TEXT NOT NULL,
  new_amount INTEGER NOT NULL CHECK (new_amount BETWEEN 1 AND 100000000),
  effective_date TEXT NOT NULL CHECK (effective_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  notice_sent_date TEXT
    CHECK (notice_sent_date IS NULL OR notice_sent_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  note TEXT CHECK (note IS NULL OR length(note) BETWEEN 1 AND 500),
  status TEXT NOT NULL CHECK (status IN ('proposed', 'applied', 'cancelled')),
  -- The ongoing rent the change replaced, recorded when it was applied.
  previous_amount INTEGER CHECK (previous_amount IS NULL OR previous_amount BETWEEN 1 AND 100000000),
  applied_at TEXT,
  cancelled_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (account_id, id),
  FOREIGN KEY (account_id, contract_id) REFERENCES contracts(account_id, id) ON DELETE RESTRICT
);

CREATE INDEX rent_changes_contract_idx ON rent_changes(account_id, contract_id, effective_date);

-- The history also keeps corrections of deposit movements, so its list of subjects grows.
-- SQLite cannot change a CHECK in place: the table is rebuilt with the same rows.
CREATE TABLE rent_history_rebuilt (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  account_id TEXT NOT NULL,
  contract_id TEXT NOT NULL,
  subject_type TEXT NOT NULL CHECK (
    subject_type IN ('expected_rent', 'rent_receipt', 'rent_reduction', 'rent_allocation', 'deposit_movement')
  ),
  subject_id TEXT NOT NULL,
  related_id TEXT,
  action TEXT NOT NULL CHECK (action IN ('added', 'changed', 'removed')),
  amount_before INTEGER,
  amount_after INTEGER,
  date_before TEXT,
  date_after TEXT,
  actor_user_id TEXT,
  occurred_at TEXT NOT NULL,
  FOREIGN KEY (account_id, contract_id) REFERENCES contracts(account_id, id) ON DELETE RESTRICT
);

INSERT INTO rent_history_rebuilt
  (id, account_id, contract_id, subject_type, subject_id, related_id, action, amount_before,
   amount_after, date_before, date_after, actor_user_id, occurred_at)
SELECT id, account_id, contract_id, subject_type, subject_id, related_id, action, amount_before,
  amount_after, date_before, date_after, actor_user_id, occurred_at
FROM rent_history;

DROP TABLE rent_history;

ALTER TABLE rent_history_rebuilt RENAME TO rent_history;

CREATE INDEX rent_history_contract_idx ON rent_history(account_id, contract_id, occurred_at, id);

CREATE INDEX rent_history_subject_idx ON rent_history(account_id, subject_id);

CREATE INDEX rent_history_related_idx ON rent_history(account_id, related_id);
