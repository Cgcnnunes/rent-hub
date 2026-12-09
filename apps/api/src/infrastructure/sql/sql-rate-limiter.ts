import { MillisecondsPerEnum } from '@rent-hub/contracts';

import type { RateLimiter } from '../../application/auth/ports.ts';

import { numberColumn } from './sql-database.ts';
import type { SqlDatabase } from './sql-database.ts';

const RETENTION_SECONDS = 172_800;

const DELETE_OLD_SQL = 'DELETE FROM rate_limits WHERE window_start < ?';

const INCREMENT_SQL = `
  INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1)
  ON CONFLICT (key, window_start) DO UPDATE SET count = count + 1
  RETURNING count
`;

const COUNT_SQL =
  'SELECT count FROM rate_limits WHERE key = ? AND window_start = ?';

const COUNT_COLUMN = 'count';

function windowStart(now: Date, windowSeconds: number): number {
  const seconds = Math.floor(now.getTime() / MillisecondsPerEnum.SECOND);

  return seconds - (seconds % windowSeconds);
}

export function createSqlRateLimiter(database: SqlDatabase): RateLimiter {
  return {
    async count(key, windowSeconds, now) {
      const rows = await database.query({
        sql: COUNT_SQL,
        values: [key, windowStart(now, windowSeconds)],
      });

      return rows.length > 0 ? numberColumn(rows[0], COUNT_COLUMN) : 0;
    },

    async increment(key, windowSeconds, now) {
      const start = windowStart(now, windowSeconds);

      await database.batch([
        { sql: DELETE_OLD_SQL, values: [start - RETENTION_SECONDS] },
      ]);

      const rows = await database.query({
        sql: INCREMENT_SQL,
        values: [key, start],
      });

      return numberColumn(rows[0], COUNT_COLUMN);
    },
  };
}
