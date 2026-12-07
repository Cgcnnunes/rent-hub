INSERT INTO users (id, created_at) VALUES
  ('synthetic-user-owner', '2026-01-01T00:00:00.000Z'),
  ('synthetic-user-editor', '2026-01-01T00:00:00.000Z'),
  ('synthetic-user-viewer', '2026-01-01T00:00:00.000Z'),
  ('synthetic-user-second-owner', '2026-01-01T00:00:00.000Z')
ON CONFLICT (id) DO NOTHING;

INSERT INTO accounts (id, owner_user_id, created_at) VALUES
  ('synthetic-account-first', 'synthetic-user-owner', '2026-01-01T00:00:00.000Z'),
  ('synthetic-account-second', 'synthetic-user-second-owner', '2026-01-01T00:00:00.000Z')
ON CONFLICT (id) DO NOTHING;

INSERT INTO account_memberships (account_id, user_id, created_at) VALUES
  ('synthetic-account-first', 'synthetic-user-owner', '2026-01-01T00:00:00.000Z'),
  ('synthetic-account-first', 'synthetic-user-editor', '2026-01-01T00:00:00.000Z'),
  ('synthetic-account-first', 'synthetic-user-viewer', '2026-01-01T00:00:00.000Z'),
  ('synthetic-account-second', 'synthetic-user-second-owner', '2026-01-01T00:00:00.000Z'),
  ('synthetic-account-second', 'synthetic-user-editor', '2026-01-01T00:00:00.000Z')
ON CONFLICT (account_id, user_id) DO NOTHING;

INSERT INTO membership_area_access (account_id, user_id, area, access_level) VALUES
  ('synthetic-account-first', 'synthetic-user-editor', 'documents', 'viewer'),
  ('synthetic-account-first', 'synthetic-user-editor', 'payments', 'editor'),
  ('synthetic-account-first', 'synthetic-user-editor', 'properties', 'editor'),
  ('synthetic-account-first', 'synthetic-user-viewer', 'documents', 'no_access'),
  ('synthetic-account-first', 'synthetic-user-viewer', 'payments', 'viewer'),
  ('synthetic-account-first', 'synthetic-user-viewer', 'properties', 'viewer'),
  ('synthetic-account-second', 'synthetic-user-editor', 'properties', 'viewer')
ON CONFLICT (account_id, user_id, area) DO NOTHING;
