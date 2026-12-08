CREATE TABLE deleted_items (
  account_id TEXT NOT NULL,
  resource_type TEXT NOT NULL CHECK (length(trim(resource_type)) > 0),
  resource_id TEXT NOT NULL CHECK (length(trim(resource_id)) > 0),
  area TEXT NOT NULL CHECK (length(trim(area)) > 0),
  associated_area TEXT CHECK (associated_area IS NULL OR length(trim(associated_area)) > 0),
  label TEXT NOT NULL CHECK (length(label) BETWEEN 1 AND 200),
  parent_resource_type TEXT,
  parent_resource_id TEXT,
  deleted_by_user_id TEXT NOT NULL,
  deleted_at TEXT NOT NULL,
  purge_after TEXT NOT NULL,
  PRIMARY KEY (account_id, resource_type, resource_id),
  CHECK (purge_after > deleted_at),
  CHECK ((parent_resource_type IS NULL) = (parent_resource_id IS NULL)),
  FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE RESTRICT,
  FOREIGN KEY (deleted_by_user_id) REFERENCES users(id) ON DELETE RESTRICT
);

CREATE INDEX deleted_items_purge_after_idx ON deleted_items(purge_after);

CREATE INDEX deleted_items_parent_idx
  ON deleted_items(account_id, parent_resource_type, parent_resource_id);

CREATE TABLE activity_logs (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(trim(id)) > 0),
  account_id TEXT NOT NULL,
  actor_user_id TEXT,
  action TEXT NOT NULL CHECK (length(trim(action)) > 0),
  area TEXT,
  associated_area TEXT,
  resource_type TEXT NOT NULL CHECK (length(trim(resource_type)) > 0),
  resource_id TEXT NOT NULL CHECK (length(trim(resource_id)) > 0),
  occurred_at TEXT NOT NULL,
  FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE RESTRICT
);

CREATE INDEX activity_logs_account_idx ON activity_logs(account_id, occurred_at, id);

CREATE INDEX activity_logs_occurred_at_idx ON activity_logs(occurred_at);
