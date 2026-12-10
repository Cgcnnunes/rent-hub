import type { NotificationRepository } from '../../application/notifications/index.ts';

import { textColumn } from './sql-database.ts';
import type { SqlDatabase } from './sql-database.ts';

const SELECT_READS_SQL = `
  SELECT notification_id, read_at FROM notification_reads
  WHERE account_id = ? AND user_id = ?
`;

const INSERT_READ_SQL = `
  INSERT INTO notification_reads (account_id, user_id, notification_id, read_at)
  VALUES (?, ?, ?, ?)
  ON CONFLICT (account_id, user_id, notification_id) DO NOTHING
`;

const DELETE_READ_SQL = `
  DELETE FROM notification_reads
  WHERE account_id = ? AND user_id = ? AND notification_id = ?
`;

export function createSqlNotificationRepository(
  database: SqlDatabase,
): NotificationRepository {
  return {
    async listReads(accountId, userId) {
      const rows = await database.query({
        sql: SELECT_READS_SQL,
        values: [accountId, userId],
      });

      return new Map(
        rows.map((row) => [
          textColumn(row, 'notification_id'),
          textColumn(row, 'read_at'),
        ]),
      );
    },

    async markRead(accountId, userId, notificationId, readAt) {
      await database.batch([
        {
          sql: INSERT_READ_SQL,
          values: [accountId, userId, notificationId, readAt],
        },
      ]);
    },

    async markUnread(accountId, userId, notificationId) {
      await database.batch([
        {
          sql: DELETE_READ_SQL,
          values: [accountId, userId, notificationId],
        },
      ]);
    },
  };
}
