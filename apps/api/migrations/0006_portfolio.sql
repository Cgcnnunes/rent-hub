CREATE TABLE properties (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  account_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (name = trim(name) AND length(name) BETWEEN 1 AND 100),
  address TEXT NOT NULL CHECK (address = trim(address) AND length(address) BETWEEN 1 AND 200),
  building_number TEXT
    CHECK (building_number IS NULL OR (building_number = trim(building_number) AND length(building_number) BETWEEN 1 AND 20)),
  floor_door TEXT
    CHECK (floor_door IS NULL OR (floor_door = trim(floor_door) AND length(floor_door) BETWEEN 1 AND 40)),
  postal_code TEXT NOT NULL CHECK (postal_code GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9][0-9]'),
  locality TEXT NOT NULL CHECK (locality = trim(locality) AND length(locality) BETWEEN 1 AND 100),
  property_type TEXT
    CHECK (property_type IS NULL OR property_type IN ('apartment', 'house', 'commercial', 'garage', 'land', 'other')),
  bedrooms INTEGER CHECK (bedrooms IS NULL OR bedrooms BETWEEN 0 AND 99),
  area_square_meters REAL
    CHECK (area_square_meters IS NULL OR (area_square_meters > 0 AND area_square_meters <= 100000)),
  notes TEXT CHECK (notes IS NULL OR (notes = trim(notes) AND length(notes) BETWEEN 1 AND 2000)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archived_at TEXT,
  deleted_at TEXT,
  UNIQUE (account_id, id),
  FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE RESTRICT
);

CREATE INDEX properties_account_idx ON properties(account_id, name, id);

CREATE TABLE rentable_rooms (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  account_id TEXT NOT NULL,
  property_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (name = trim(name) AND length(name) BETWEEN 1 AND 100),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archived_at TEXT,
  deleted_at TEXT,
  UNIQUE (account_id, id),
  FOREIGN KEY (account_id, property_id) REFERENCES properties(account_id, id) ON DELETE RESTRICT
);

CREATE INDEX rentable_rooms_property_idx ON rentable_rooms(account_id, property_id, name, id);

CREATE TABLE tenants (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  account_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (name = trim(name) AND length(name) BETWEEN 1 AND 150),
  email TEXT CHECK (email IS NULL OR (email = trim(email) AND length(email) BETWEEN 3 AND 254)),
  phone TEXT CHECK (phone IS NULL OR (phone = trim(phone) AND length(phone) BETWEEN 6 AND 20)),
  nif TEXT CHECK (nif IS NULL OR nif GLOB '[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]'),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archived_at TEXT,
  deleted_at TEXT,
  UNIQUE (account_id, id),
  FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE RESTRICT
);

CREATE INDEX tenants_account_idx ON tenants(account_id, name, id);

CREATE TABLE property_tenants (
  account_id TEXT NOT NULL,
  property_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (property_id, tenant_id),
  FOREIGN KEY (account_id, property_id) REFERENCES properties(account_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (account_id, tenant_id) REFERENCES tenants(account_id, id) ON DELETE RESTRICT
);

CREATE INDEX property_tenants_tenant_idx ON property_tenants(account_id, tenant_id);
