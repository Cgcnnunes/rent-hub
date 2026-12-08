CREATE UNIQUE INDEX rentable_rooms_property_room_idx ON rentable_rooms(account_id, property_id, id);

CREATE TABLE contracts (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  account_id TEXT NOT NULL,
  property_id TEXT NOT NULL,
  room_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('draft', 'signed', 'cancelled')),
  start_date TEXT NOT NULL CHECK (start_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  end_date TEXT NOT NULL
    CHECK (end_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND end_date >= start_date),
  current_end_date TEXT NOT NULL
    CHECK (current_end_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND current_end_date >= end_date),
  early_end_date TEXT
    CHECK (early_end_date IS NULL OR (
      early_end_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
      AND early_end_date >= start_date AND early_end_date < current_end_date
    )),
  reserved_end_date TEXT NOT NULL
    CHECK (reserved_end_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND reserved_end_date >= start_date),
  other_adults INTEGER CHECK (other_adults IS NULL OR other_adults BETWEEN 0 AND 99),
  children INTEGER CHECK (children IS NULL OR children BETWEEN 0 AND 99),
  pets TEXT NOT NULL DEFAULT 'unknown' CHECK (pets IN ('yes', 'no', 'unknown')),
  rent_amount INTEGER CHECK (rent_amount IS NULL OR rent_amount BETWEEN 1 AND 100000000),
  rent_frequency TEXT
    CHECK (rent_frequency IS NULL OR rent_frequency IN ('weekly', 'monthly', 'quarterly', 'semiannual', 'yearly')),
  deposit_amount INTEGER CHECK (deposit_amount IS NULL OR deposit_amount BETWEEN 1 AND 100000000),
  renewal_months INTEGER CHECK (renewal_months IS NULL OR renewal_months BETWEEN 1 AND 120),
  notice_deadline TEXT
    CHECK (notice_deadline IS NULL OR notice_deadline GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  non_renewal_notice_date TEXT
    CHECK (non_renewal_notice_date IS NULL OR non_renewal_notice_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  non_renewal_end_date TEXT
    CHECK (non_renewal_end_date IS NULL OR non_renewal_end_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  signed_at TEXT,
  cancelled_at TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  UNIQUE (account_id, id),
  CHECK ((rent_amount IS NULL) = (rent_frequency IS NULL)),
  CHECK ((non_renewal_notice_date IS NULL) = (non_renewal_end_date IS NULL)),
  FOREIGN KEY (account_id, property_id) REFERENCES properties(account_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (account_id, property_id, room_id)
    REFERENCES rentable_rooms(account_id, property_id, id) ON DELETE RESTRICT
);

CREATE INDEX contracts_property_idx ON contracts(account_id, property_id, status, start_date);

CREATE INDEX contracts_room_idx ON contracts(account_id, room_id);

CREATE TABLE contract_tenants (
  account_id TEXT NOT NULL,
  contract_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (contract_id, tenant_id),
  FOREIGN KEY (account_id, contract_id) REFERENCES contracts(account_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (account_id, tenant_id) REFERENCES tenants(account_id, id) ON DELETE RESTRICT
);

CREATE INDEX contract_tenants_tenant_idx ON contract_tenants(account_id, tenant_id);

CREATE TABLE contract_periods (
  account_id TEXT NOT NULL,
  contract_id TEXT NOT NULL,
  sequence INTEGER NOT NULL CHECK (sequence >= 1),
  start_date TEXT NOT NULL CHECK (start_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  end_date TEXT NOT NULL
    CHECK (end_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND end_date >= start_date),
  confirmed_at TEXT NOT NULL,
  PRIMARY KEY (contract_id, sequence),
  FOREIGN KEY (account_id, contract_id) REFERENCES contracts(account_id, id) ON DELETE RESTRICT
);
