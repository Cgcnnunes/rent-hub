import type { PreferencesRepository } from '../../application/preferences/index.ts';

import { numberColumn, textColumn } from './sql-database.ts';
import type { SqlDatabase } from './sql-database.ts';
import { SQL_TRUE, sqlBoolean } from './sql-text.ts';

const SELECT_PREFERENCES_SQL = `
  SELECT theme, locale, date_format, time_zone, notify_overdue_rent, notify_renewal_reminders
  FROM user_preferences WHERE user_id = ?
`;

const UPSERT_PREFERENCES_SQL = `
  INSERT INTO user_preferences
    (user_id, theme, locale, date_format, time_zone, notify_overdue_rent,
     notify_renewal_reminders, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT (user_id) DO UPDATE SET
    theme = excluded.theme,
    locale = excluded.locale,
    date_format = excluded.date_format,
    time_zone = excluded.time_zone,
    notify_overdue_rent = excluded.notify_overdue_rent,
    notify_renewal_reminders = excluded.notify_renewal_reminders,
    updated_at = excluded.updated_at
`;

export function createSqlPreferencesRepository(
  database: SqlDatabase,
): PreferencesRepository {
  return {
    async find(userId) {
      const rows = await database.query({
        sql: SELECT_PREFERENCES_SQL,
        values: [userId],
      });

      if (rows.length === 0) return null;

      return {
        dateFormat: textColumn(rows[0], 'date_format'),
        locale: textColumn(rows[0], 'locale'),
        notifyOverdueRent:
          numberColumn(rows[0], 'notify_overdue_rent') === SQL_TRUE,
        notifyRenewalReminders:
          numberColumn(rows[0], 'notify_renewal_reminders') === SQL_TRUE,
        theme: textColumn(rows[0], 'theme'),
        timeZone: textColumn(rows[0], 'time_zone'),
      };
    },

    async save(userId, preferences, now) {
      await database.batch([
        {
          sql: UPSERT_PREFERENCES_SQL,
          values: [
            userId,
            preferences.theme,
            preferences.locale,
            preferences.dateFormat,
            preferences.timeZone,
            sqlBoolean(preferences.notifyOverdueRent),
            sqlBoolean(preferences.notifyRenewalReminders),
            now,
          ],
        },
      ]);
    },
  };
}
