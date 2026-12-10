-- The days before the notice deadline on which members are reminded, as whole numbers
-- separated by commas, largest first. An empty text turns the reminders off.
ALTER TABLE contracts ADD COLUMN notice_reminder_days TEXT NOT NULL DEFAULT '60,30,7'
  CHECK (notice_reminder_days NOT GLOB '*[^0-9,]*');

-- Whether a person is told about overdue rent and reminded of notice deadlines.
ALTER TABLE user_preferences ADD COLUMN notify_overdue_rent INTEGER NOT NULL DEFAULT 1
  CHECK (notify_overdue_rent IN (0, 1));

ALTER TABLE user_preferences ADD COLUMN notify_renewal_reminders INTEGER NOT NULL DEFAULT 1
  CHECK (notify_renewal_reminders IN (0, 1));

-- Notifications are not stored: they follow from the records each time they are read. Only
-- the alerts a member has read are kept, by the alert's identifier. Removing a member deletes
-- these rows in the same batch. There is no cascade: D1 counts the rows a cascade deletes
-- among the changes of the statement that caused it, and local SQLite does not.
CREATE TABLE notification_reads (
  account_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  notification_id TEXT NOT NULL CHECK (length(notification_id) BETWEEN 1 AND 64),
  read_at TEXT NOT NULL,
  PRIMARY KEY (account_id, user_id, notification_id),
  FOREIGN KEY (account_id, user_id)
    REFERENCES account_memberships(account_id, user_id) ON DELETE RESTRICT
);
