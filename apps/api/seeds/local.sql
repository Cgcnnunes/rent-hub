INSERT INTO users (id, created_at) VALUES
  ('synthetic-user-owner', '2026-01-01T00:00:00.000Z'),
  ('synthetic-user-editor', '2026-01-01T00:00:00.000Z'),
  ('synthetic-user-viewer', '2026-01-01T00:00:00.000Z'),
  ('synthetic-user-second-owner', '2026-01-01T00:00:00.000Z')
ON CONFLICT (id) DO NOTHING;

INSERT INTO accounts (id, owner_user_id, created_at, name) VALUES
  ('synthetic-account-first', 'synthetic-user-owner', '2026-01-01T00:00:00.000Z', 'Conta sintética A'),
  ('synthetic-account-second', 'synthetic-user-second-owner', '2026-01-01T00:00:00.000Z', 'Conta sintética B')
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

INSERT INTO invitations (id, account_id, email, token_hash, invited_by_user_id, created_at, expires_at) VALUES
  ('synthetic-invitation-pending', 'synthetic-account-first', 'synthetic-invitee@example.test', 'synthetic-unusable-token-hash', 'synthetic-user-owner', '2026-01-01T00:00:00.000Z', '2099-01-01T00:00:00.000Z')
ON CONFLICT (id) DO NOTHING;

INSERT INTO invitation_area_access (invitation_id, area, access_level) VALUES
  ('synthetic-invitation-pending', 'payments', 'viewer'),
  ('synthetic-invitation-pending', 'properties', 'viewer')
ON CONFLICT (invitation_id, area) DO NOTHING;

INSERT INTO properties (id, account_id, name, address, building_number, postal_code, locality, property_type, bedrooms, created_at, updated_at) VALUES
  ('synthetic-property-first', 'synthetic-account-first', 'Synthetic Apartment', 'Rua Sintética', '1', '1000-001', 'Lisboa', 'apartment', 2, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('synthetic-property-second', 'synthetic-account-second', 'Synthetic House', 'Avenida Fictícia', NULL, '4000-001', 'Porto', 'house', NULL, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')
ON CONFLICT (id) DO NOTHING;

INSERT INTO rentable_rooms (id, account_id, property_id, name, created_at, updated_at) VALUES
  ('synthetic-room-first', 'synthetic-account-first', 'synthetic-property-first', 'Synthetic Room', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')
ON CONFLICT (id) DO NOTHING;

INSERT INTO tenants (id, account_id, name, email, created_at, updated_at) VALUES
  ('synthetic-tenant-first', 'synthetic-account-first', 'Synthetic Tenant', 'synthetic-tenant@example.test', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')
ON CONFLICT (id) DO NOTHING;

INSERT INTO property_tenants (account_id, property_id, tenant_id, created_at) VALUES
  ('synthetic-account-first', 'synthetic-property-first', 'synthetic-tenant-first', '2026-01-01T00:00:00.000Z')
ON CONFLICT (property_id, tenant_id) DO NOTHING;

INSERT INTO contracts (id, account_id, property_id, room_id, status, start_date, end_date, current_end_date, reserved_end_date, rent_amount, rent_frequency, renewal_months, signed_at, created_at, updated_at) VALUES
  ('synthetic-contract-signed', 'synthetic-account-first', 'synthetic-property-first', 'synthetic-room-first', 'signed', '2026-01-01', '2026-12-31', '2026-12-31', '2027-12-31', 45000, 'monthly', 12, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('synthetic-contract-draft', 'synthetic-account-first', 'synthetic-property-first', 'synthetic-room-first', 'draft', '2028-01-01', '2028-12-31', '2028-12-31', '2028-12-31', NULL, NULL, NULL, NULL, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')
ON CONFLICT (id) DO NOTHING;

INSERT INTO contract_tenants (account_id, contract_id, tenant_id, created_at) VALUES
  ('synthetic-account-first', 'synthetic-contract-signed', 'synthetic-tenant-first', '2026-01-01T00:00:00.000Z'),
  ('synthetic-account-first', 'synthetic-contract-draft', 'synthetic-tenant-first', '2026-01-01T00:00:00.000Z')
ON CONFLICT (contract_id, tenant_id) DO NOTHING;

INSERT INTO rent_ledgers (account_id, contract_id, version) VALUES
  ('synthetic-account-first', 'synthetic-contract-signed', 1)
ON CONFLICT (contract_id) DO NOTHING;

INSERT INTO expected_rents (id, account_id, contract_id, period_start, period_end, due_date, amount, created_at, updated_at) VALUES
  ('synthetic-expected-rent-january', 'synthetic-account-first', 'synthetic-contract-signed', '2026-01-01', '2026-01-31', '2026-01-08', 45000, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
  ('synthetic-expected-rent-february', 'synthetic-account-first', 'synthetic-contract-signed', '2026-02-01', '2026-02-28', '2026-02-08', 45000, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')
ON CONFLICT (id) DO NOTHING;

INSERT INTO rent_receipts (id, account_id, contract_id, received_date, amount, method, created_at, updated_at) VALUES
  ('synthetic-rent-receipt-first', 'synthetic-account-first', 'synthetic-contract-signed', '2026-01-05', 50000, 'bank_transfer', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')
ON CONFLICT (id) DO NOTHING;

INSERT INTO rent_allocations (account_id, receipt_id, expected_rent_id, amount, created_at) VALUES
  ('synthetic-account-first', 'synthetic-rent-receipt-first', 'synthetic-expected-rent-january', 45000, '2026-01-01T00:00:00.000Z')
ON CONFLICT (receipt_id, expected_rent_id) DO NOTHING;

INSERT INTO rent_schedules (account_id, contract_id, frequency, amount, due_day, due_weekday, due_month, automatic, updated_at) VALUES
  ('synthetic-account-first', 'synthetic-contract-signed', 'monthly', 45000, 8, NULL, 1, 0, '2026-01-01T00:00:00.000Z')
ON CONFLICT (contract_id) DO NOTHING;

INSERT INTO deposit_movements (id, account_id, contract_id, kind, movement_date, amount, explanation, created_at, updated_at) VALUES
  ('synthetic-deposit-received', 'synthetic-account-first', 'synthetic-contract-signed', 'received', '2026-01-02', 90000, NULL, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')
ON CONFLICT (id) DO NOTHING;

INSERT INTO rent_changes (id, account_id, contract_id, new_amount, effective_date, notice_sent_date, status, created_at, updated_at) VALUES
  ('synthetic-rent-change-proposed', 'synthetic-account-first', 'synthetic-contract-signed', 47000, '2027-01-01', '2026-10-01', 'proposed', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')
ON CONFLICT (id) DO NOTHING;
