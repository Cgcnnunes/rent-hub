import { MillisecondsPerEnum } from '@rent-hub/contracts';

import type { Clock, EmailSender } from '../../application/auth/index.ts';

import { textColumn } from './sql-database.ts';
import type { SqlDatabase } from './sql-database.ts';

// The longest-lived link an email carries is an invitation, valid for seven days.
const OUTBOX_RETENTION_DAYS = 7;

const OUTBOX_RETENTION_MILLISECONDS =
  OUTBOX_RETENTION_DAYS * MillisecondsPerEnum.DAY;

const DELETE_OLD_SQL = 'DELETE FROM email_outbox WHERE created_at < ?';

const INSERT_SQL =
  'INSERT INTO email_outbox (id, recipient, subject, body, created_at) VALUES (?, ?, ?, ?, ?)';

const LATEST_SQL =
  'SELECT body FROM email_outbox WHERE recipient = ? ORDER BY created_at DESC, rowid DESC LIMIT 1';

const BODY_COLUMN = 'body';

/** Records emails in the `email_outbox` table without delivering them, for environments with no email provider. */
export function createSqlEmailOutbox(
  database: SqlDatabase,
  clock: Clock,
): EmailSender {
  return {
    async send(message) {
      const now = clock.now();

      const cutoff = new Date(now.getTime() - OUTBOX_RETENTION_MILLISECONDS);

      await database.batch([
        { sql: DELETE_OLD_SQL, values: [cutoff.toISOString()] },
        {
          sql: INSERT_SQL,
          values: [
            crypto.randomUUID(),
            message.to,
            message.subject,
            message.text,
            now.toISOString(),
          ],
        },
      ]);
    },
  };
}

/** The text of the latest email recorded for an address, or null. */
export async function latestOutboxEmail(
  database: SqlDatabase,
  recipient: string,
): Promise<string | null> {
  const [row] = await database.query({ sql: LATEST_SQL, values: [recipient] });

  return row === undefined ? null : textColumn(row, BODY_COLUMN);
}
