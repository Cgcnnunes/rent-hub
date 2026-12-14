-- Earlier versions keep working after this migration.
--
-- The letter a document is: the one that announced that its contract does not renew, or the one
-- that announced a rent change of its contract. Both columns are empty for every other document.
-- `rent_change_id` has no foreign key, like `record_id`: a document is linked by a statement that
-- succeeds only while the rent change belongs to its contract.
ALTER TABLE documents ADD COLUMN letter_type TEXT
  CHECK (letter_type IS NULL OR letter_type IN ('non_renewal', 'rent_change'));

ALTER TABLE documents ADD COLUMN rent_change_id TEXT
  CHECK ((rent_change_id IS NOT NULL) = (letter_type IS 'rent_change'));
