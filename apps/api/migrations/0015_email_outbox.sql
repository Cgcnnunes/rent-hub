-- Emails a Worker records instead of sending, while no email provider is chosen. Only the TEST
-- Worker writes here, and the Worker refuses to record emails in PROD. The table exists in every
-- database so that all environments run the same migrations. A row holds a working sign-in or
-- invitation link, so rows older than seven days, the longest such link, are deleted each time
-- an email is recorded.
CREATE TABLE email_outbox (
  id TEXT PRIMARY KEY NOT NULL,
  recipient TEXT NOT NULL CHECK (length(recipient) > 0),
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX email_outbox_by_recipient ON email_outbox (recipient, created_at);

CREATE INDEX email_outbox_by_age ON email_outbox (created_at);
