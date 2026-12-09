import type { ActivityRecord } from '../../application/activity.ts';
import type {
  DeletedItemRecord,
  LifecycleRepository,
} from '../../application/lifecycle/ports.ts';

import { ALWAYS, activityInsert } from './sql-activity.ts';
import type { SqlCondition } from './sql-activity.ts';
import { optionalTextColumn, textColumn } from './sql-database.ts';
import type {
  SqlDatabase,
  SqlRow,
  SqlStatement,
  SqlValue,
} from './sql-database.ts';
import { SqlFragmentEnum } from './sql-text.ts';

export const OBJECT_KEY_COLUMN = 'object_key';

export interface SqlResourceLifecycle {
  objectKeys?(item: DeletedItemRecord): SqlStatement;

  purge(item: DeletedItemRecord, condition: SqlCondition): SqlStatement[];

  resourceType: string;

  restore(item: DeletedItemRecord, condition: SqlCondition): SqlStatement[];
}

const ITEM_COLUMNS = `
  SELECT account_id, resource_type, resource_id, area, associated_area, label,
    parent_resource_type, parent_resource_id, deleted_by_user_id, deleted_at, purge_after
  FROM deleted_items
`;

const SELECT_ITEM_SQL = `${ITEM_COLUMNS} WHERE account_id = ? AND resource_type = ? AND resource_id = ?`;

const SELECT_ITEMS_SQL = `
  ${ITEM_COLUMNS} WHERE account_id = ? AND purge_after > ?
  ORDER BY deleted_at DESC, resource_type, resource_id
`;

const SELECT_EXPIRED_SQL = `
  ${ITEM_COLUMNS} WHERE purge_after <= ?
  ORDER BY (parent_resource_type IS NULL), purge_after, account_id, resource_type, resource_id
  LIMIT ?
`;

const INSERT_ITEM_SQL = `
  INSERT INTO deleted_items
    (account_id, resource_type, resource_id, area, associated_area, label,
     parent_resource_type, parent_resource_id, deleted_by_user_id, deleted_at, purge_after)
  SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
  WHERE
`;

const NO_DELETED_CHILD_SQL = `
  NOT EXISTS (
    SELECT 1 FROM deleted_items child
    WHERE child.account_id = item.account_id
      AND child.parent_resource_type = item.resource_type
      AND child.parent_resource_id = item.resource_id
  )
`;

const NO_DELETED_PARENT_SQL = `
  NOT EXISTS (
    SELECT 1 FROM deleted_items parent
    WHERE parent.account_id = item.account_id
      AND parent.resource_type = item.parent_resource_type
      AND parent.resource_id = item.parent_resource_id
  )
`;

const ITEM_MATCH_SQL =
  'item.account_id = ? AND item.resource_type = ? AND item.resource_id = ?';

const PURGEABLE_SQL = `${ITEM_MATCH_SQL} AND item.purge_after <= ? AND ${NO_DELETED_CHILD_SQL}`;

const RESTORABLE_SQL = `${ITEM_MATCH_SQL} AND item.purge_after > ? AND ${NO_DELETED_PARENT_SQL}`;

const ACTIVITY_COLUMNS = `
  SELECT id, account_id, actor_user_id, action, area, associated_area,
    resource_type, resource_id, occurred_at
  FROM activity_logs
`;

const SELECT_ACTIVITY_SQL = `${ACTIVITY_COLUMNS} WHERE account_id = ? AND id = ?`;

const ACTIVITY_BEFORE_SQL =
  'AND (occurred_at < ? OR (occurred_at = ? AND id < ?))';

const ACTIVITY_ORDER_SQL = 'ORDER BY occurred_at DESC, id DESC LIMIT ?';

const ACCOUNT_ENTRY_SQL = 'area IS NULL';

const NO_ENTRY_SQL = '1 = 0';

const DELETE_ACTIVITY_SQL = 'DELETE FROM activity_logs WHERE occurred_at < ?';

const OR_SEPARATOR = ' OR ';

function exists(matchSql: string): string {
  return `EXISTS (SELECT 1 FROM deleted_items item WHERE ${matchSql})`;
}

function deleteItem(matchSql: string): string {
  return `DELETE FROM deleted_items AS item WHERE ${matchSql}`;
}

function toItem(row: SqlRow): DeletedItemRecord {
  const parentType = optionalTextColumn(row, 'parent_resource_type');

  const parentId = optionalTextColumn(row, 'parent_resource_id');

  return {
    accountId: textColumn(row, 'account_id'),
    area: textColumn(row, 'area'),
    associatedArea: optionalTextColumn(row, 'associated_area'),
    deletedAt: textColumn(row, 'deleted_at'),
    deletedByUserId: textColumn(row, 'deleted_by_user_id'),
    label: textColumn(row, 'label'),
    parent:
      parentType !== null && parentId !== null
        ? { resourceId: parentId, resourceType: parentType }
        : null,
    purgeAfter: textColumn(row, 'purge_after'),
    resourceId: textColumn(row, 'resource_id'),
    resourceType: textColumn(row, 'resource_type'),
  };
}

function toActivity(row: SqlRow): ActivityRecord {
  return {
    accountId: textColumn(row, 'account_id'),
    action: textColumn(row, 'action'),
    actorUserId: optionalTextColumn(row, 'actor_user_id'),
    area: optionalTextColumn(row, 'area'),
    associatedArea: optionalTextColumn(row, 'associated_area'),
    id: textColumn(row, 'id'),
    occurredAt: textColumn(row, 'occurred_at'),
    resourceId: textColumn(row, 'resource_id'),
    resourceType: textColumn(row, 'resource_type'),
  };
}

function placeholders(count: number): string {
  return Array.from({ length: count }, () => SqlFragmentEnum.PLACEHOLDER).join(
    SqlFragmentEnum.LIST_SEPARATOR,
  );
}

export function softDeleteStatements(
  item: DeletedItemRecord,
  activity: ActivityRecord,
  condition: SqlCondition = ALWAYS,
): SqlStatement[] {
  return [
    {
      sql: `${INSERT_ITEM_SQL} ${condition.sql}`,
      values: [
        item.accountId,
        item.resourceType,
        item.resourceId,
        item.area,
        item.associatedArea,
        item.label,
        item.parent?.resourceType ?? null,
        item.parent?.resourceId ?? null,
        item.deletedByUserId,
        item.deletedAt,
        item.purgeAfter,
        ...condition.values,
      ],
    },
    activityInsert(activity, condition),
  ];
}

export function createSqlLifecycleRepository(
  database: SqlDatabase,
  resources: SqlResourceLifecycle[],
): LifecycleRepository {
  function resourceFor(item: DeletedItemRecord): SqlResourceLifecycle {
    const resource = resources.find(
      (candidate) => candidate.resourceType === item.resourceType,
    );

    if (!resource) throw new Error('Unknown deleted resource type');

    return resource;
  }

  async function finish(
    matchSql: string,
    item: DeletedItemRecord,
    now: string,
    activity: ActivityRecord,
    statements: (
      resource: SqlResourceLifecycle,
      condition: SqlCondition,
    ) => SqlStatement[],
  ): Promise<boolean> {
    const values: SqlValue[] = [
      item.accountId,
      item.resourceType,
      item.resourceId,
      now,
    ];

    const condition: SqlCondition = { sql: exists(matchSql), values };

    const changes = await database.batch([
      activityInsert(activity, condition),
      ...statements(resourceFor(item), condition),
      { sql: deleteItem(matchSql), values },
    ]);

    return changes[changes.length - 1] === 1;
  }

  return {
    async deleteActivityBefore(cutoff) {
      const [removed] = await database.batch([
        { sql: DELETE_ACTIVITY_SQL, values: [cutoff] },
      ]);

      return removed;
    },

    async findActivity(accountId, id) {
      const rows = await database.query({
        sql: SELECT_ACTIVITY_SQL,
        values: [accountId, id],
      });

      return rows.length > 0 ? toActivity(rows[0]) : null;
    },

    async findDeletedItem(accountId, key) {
      const rows = await database.query({
        sql: SELECT_ITEM_SQL,
        values: [accountId, key.resourceType, key.resourceId],
      });

      return rows.length > 0 ? toItem(rows[0]) : null;
    },

    async listActivity(query) {
      const list = placeholders(query.areas.length);

      const visible = [
        ...(query.areas.length > 0
          ? [
              `(area IN (${list}) AND (associated_area IS NULL OR associated_area IN (${list})))`,
            ]
          : []),
        ...(query.includeAccountEntries ? [ACCOUNT_ENTRY_SQL] : []),
      ];

      const before = query.before;

      const rows = await database.query({
        sql: `
          ${ACTIVITY_COLUMNS}
          WHERE account_id = ?
            AND (${visible.length > 0 ? visible.join(OR_SEPARATOR) : NO_ENTRY_SQL})
            ${before ? ACTIVITY_BEFORE_SQL : ''}
          ${ACTIVITY_ORDER_SQL}
        `,
        values: [
          query.accountId,
          ...query.areas,
          ...query.areas,
          ...(before ? [before.occurredAt, before.occurredAt, before.id] : []),
          query.limit,
        ],
      });

      return rows.map(toActivity);
    },

    async listDeletedItems(accountId, now) {
      const rows = await database.query({
        sql: SELECT_ITEMS_SQL,
        values: [accountId, now],
      });

      return rows.map(toItem);
    },

    async listExpired(now, limit) {
      const rows = await database.query({
        sql: SELECT_EXPIRED_SQL,
        values: [now, limit],
      });

      return rows.map(toItem);
    },

    async listObjectKeys(item) {
      const statement = resourceFor(item).objectKeys?.(item);

      if (!statement) return [];

      const rows = await database.query(statement);

      return rows.map((row) => textColumn(row, OBJECT_KEY_COLUMN));
    },

    purge(item, now, activity) {
      return finish(PURGEABLE_SQL, item, now, activity, (resource, condition) =>
        resource.purge(item, condition),
      );
    },

    restore(item, now, activity) {
      return finish(
        RESTORABLE_SQL,
        item,
        now,
        activity,
        (resource, condition) => resource.restore(item, condition),
      );
    },
  };
}
