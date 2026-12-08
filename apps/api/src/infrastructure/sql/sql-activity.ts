import type { ActivityRecord } from '../../application/activity.ts';

import type { SqlStatement, SqlValue } from './sql-database.ts';

export interface SqlCondition {
  sql: string;
  values: SqlValue[];
}

export const ALWAYS: SqlCondition = { sql: '1 = 1', values: [] };

const INSERT_ACTIVITY_SQL = `
  INSERT INTO activity_logs
    (id, account_id, actor_user_id, action, area, associated_area, resource_type, resource_id, occurred_at)
  SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
  WHERE
`;

export function activityInsert(
  activity: ActivityRecord,
  condition: SqlCondition = ALWAYS,
): SqlStatement {
  return {
    sql: `${INSERT_ACTIVITY_SQL} ${condition.sql}`,
    values: [
      activity.id,
      activity.accountId,
      activity.actorUserId,
      activity.action,
      activity.area,
      activity.associatedArea,
      activity.resourceType,
      activity.resourceId,
      activity.occurredAt,
      ...condition.values,
    ],
  };
}
