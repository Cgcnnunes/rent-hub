-- The schedule last used to generate expected rent for a contract. With `automatic` set, the
-- entries of a renewal are generated when the renewal is confirmed.
CREATE TABLE rent_schedules (
  account_id TEXT NOT NULL,
  contract_id TEXT PRIMARY KEY NOT NULL,
  frequency TEXT NOT NULL
    CHECK (frequency IN ('weekly', 'monthly', 'quarterly', 'semiannual', 'yearly')),
  amount INTEGER NOT NULL CHECK (amount BETWEEN 1 AND 100000000),
  -- Day of the month the rent is due. A month without that day uses its last day.
  due_day INTEGER CHECK (due_day IS NULL OR due_day BETWEEN 1 AND 31),
  -- Monday is 1 and Sunday is 7.
  due_weekday INTEGER CHECK (due_weekday IS NULL OR due_weekday BETWEEN 1 AND 7),
  -- Month of the calendar period in which the rent is due, counted from 1.
  due_month INTEGER NOT NULL CHECK (due_month BETWEEN 1 AND 12),
  automatic INTEGER NOT NULL CHECK (automatic IN (0, 1)),
  updated_at TEXT NOT NULL,
  CHECK ((frequency = 'weekly') = (due_weekday IS NOT NULL)),
  CHECK ((frequency = 'weekly') = (due_day IS NULL)),
  FOREIGN KEY (account_id, contract_id) REFERENCES contracts(account_id, id) ON DELETE RESTRICT
);

-- A key the client sends with a request that records money, so that sending the request
-- again records nothing new. The fingerprint is a hash of the request, never its content.
CREATE TABLE rent_request_keys (
  account_id TEXT NOT NULL,
  request_key TEXT NOT NULL CHECK (length(request_key) BETWEEN 16 AND 128),
  contract_id TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (account_id, request_key),
  FOREIGN KEY (account_id, contract_id) REFERENCES contracts(account_id, id) ON DELETE RESTRICT
);

CREATE INDEX rent_request_keys_contract_idx ON rent_request_keys(account_id, contract_id);

CREATE INDEX rent_request_keys_created_idx ON rent_request_keys(account_id, created_at);
