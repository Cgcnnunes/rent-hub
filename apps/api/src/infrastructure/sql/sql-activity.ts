import type { ActivityRecord } from '../../application/index.ts';

import type { SqlDatabase, SqlStatement, SqlValue } from './sql-database.ts';
import { SqlFragmentEnum } from './sql-text.ts';

export interface SqlCondition {
  sql: string;
  values: SqlValue[];
}

export const ALWAYS: SqlCondition = { sql: '1 = 1', values: [] };

// A condition that holds when every one of the conditions holds.
export function allConditions(conditions: SqlCondition[]): SqlCondition {
  return {
    sql: conditions
      .map((condition) => `(${condition.sql})`)
      .join(SqlFragmentEnum.AND_SEPARATOR),
    values: conditions.flatMap((condition) => condition.values),
  };
}

const ACTIVE_IN_ACCOUNT_SQL = 'account_id = ? AND deleted_at IS NULL';

// The records of an account that are not deleted, narrowed by each filter that has a value.
export function activeListQuery(
  select: string,
  order: string,
  accountId: string,
  filters: [string, string | null][],
): SqlStatement {
  const applied = filters.flatMap(([sql, value]) =>
    value === null ? [] : [{ sql, value }],
  );

  const conditions = [ACTIVE_IN_ACCOUNT_SQL, ...applied.map(({ sql }) => sql)];

  return {
    sql: `${select} WHERE ${conditions.join(SqlFragmentEnum.AND_SEPARATOR)} ${order}`,
    values: [accountId, ...applied.map(({ value }) => value)],
  };
}

// Runs the statements together; true when the last one changed a row.
export async function lastStatementChanged(
  database: SqlDatabase,
  statements: SqlStatement[],
): Promise<boolean> {
  const changes = await database.batch(statements);

  return changes[changes.length - 1] === 1;
}

// A statement that ends with the condition, which decides whether it changes anything.
export function conditionalStatement(
  sql: string,
  values: SqlValue[],
  condition: SqlCondition,
): SqlStatement {
  return {
    sql: `${sql} ${condition.sql}`,
    values: [...values, ...condition.values],
  };
}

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
