-- One row per contract that has ever had rent records. Every change to the contract's rent
-- records applies only while the version is the one the change was computed from.
CREATE TABLE rent_ledgers (
  account_id TEXT NOT NULL,
  contract_id TEXT PRIMARY KEY NOT NULL,
  version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
  FOREIGN KEY (account_id, contract_id) REFERENCES contracts(account_id, id) ON DELETE RESTRICT
);

CREATE TABLE expected_rents (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  account_id TEXT NOT NULL,
  contract_id TEXT NOT NULL,
  period_start TEXT NOT NULL CHECK (period_start GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  period_end TEXT NOT NULL
    CHECK (period_end GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND period_end >= period_start),
  due_date TEXT NOT NULL CHECK (due_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  amount INTEGER NOT NULL CHECK (amount BETWEEN 1 AND 100000000),
  note TEXT CHECK (note IS NULL OR length(note) BETWEEN 1 AND 500),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  UNIQUE (account_id, id),
  FOREIGN KEY (account_id, contract_id) REFERENCES contracts(account_id, id) ON DELETE RESTRICT
);

-- A period has one entry per contract. A deleted entry keeps its period until it is restored or purged.
CREATE UNIQUE INDEX expected_rents_period_idx
  ON expected_rents(account_id, contract_id, period_start, period_end);

CREATE INDEX expected_rents_due_idx ON expected_rents(account_id, contract_id, due_date);

CREATE TABLE rent_receipts (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  account_id TEXT NOT NULL,
  contract_id TEXT NOT NULL,
  received_date TEXT NOT NULL CHECK (received_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  amount INTEGER NOT NULL CHECK (amount BETWEEN 1 AND 100000000),
  method TEXT
    CHECK (method IS NULL OR method IN ('bank_transfer', 'cash', 'mb_way', 'cheque', 'direct_debit', 'other')),
  note TEXT CHECK (note IS NULL OR length(note) BETWEEN 1 AND 500),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  UNIQUE (account_id, id),
  FOREIGN KEY (account_id, contract_id) REFERENCES contracts(account_id, id) ON DELETE RESTRICT
);

CREATE INDEX rent_receipts_contract_idx ON rent_receipts(account_id, contract_id, received_date);

CREATE TABLE rent_allocations (
  account_id TEXT NOT NULL,
  receipt_id TEXT NOT NULL,
  expected_rent_id TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount BETWEEN 1 AND 100000000),
  created_at TEXT NOT NULL,
  PRIMARY KEY (receipt_id, expected_rent_id),
  FOREIGN KEY (account_id, receipt_id) REFERENCES rent_receipts(account_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (account_id, expected_rent_id) REFERENCES expected_rents(account_id, id) ON DELETE RESTRICT
);

CREATE INDEX rent_allocations_expected_idx ON rent_allocations(account_id, expected_rent_id);

CREATE TABLE rent_reductions (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  account_id TEXT NOT NULL,
  expected_rent_id TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount BETWEEN 1 AND 100000000),
  explanation TEXT NOT NULL CHECK (length(explanation) BETWEEN 1 AND 500),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (account_id, expected_rent_id) REFERENCES expected_rents(account_id, id) ON DELETE RESTRICT
);

CREATE INDEX rent_reductions_expected_idx ON rent_reductions(account_id, expected_rent_id);

-- What remains of a purged expected-rent entry: the contract and the period, never the amount.
CREATE TABLE rent_period_suppressions (
  account_id TEXT NOT NULL,
  contract_id TEXT NOT NULL,
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (contract_id, period_start, period_end),
  FOREIGN KEY (account_id, contract_id) REFERENCES contracts(account_id, id) ON DELETE RESTRICT
);

-- Corrections of amounts and dates, and every allocation and reduction added, changed, or removed.
CREATE TABLE rent_history (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  account_id TEXT NOT NULL,
  contract_id TEXT NOT NULL,
  subject_type TEXT NOT NULL CHECK (subject_type IN ('expected_rent', 'rent_receipt', 'rent_reduction', 'rent_allocation')),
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

CREATE INDEX rent_history_contract_idx ON rent_history(account_id, contract_id, occurred_at, id);

CREATE INDEX rent_history_subject_idx ON rent_history(account_id, subject_id);

CREATE INDEX rent_history_related_idx ON rent_history(account_id, related_id);
