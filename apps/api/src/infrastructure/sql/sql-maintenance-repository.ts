import { ActivityResourceEnum } from '@rent-hub/contracts';

import type {
  MaintenanceRecord,
  MaintenanceRepository,
} from '../../application/maintenance/ports.ts';
import { isMaintenanceStatus } from '../../domain/maintenance.ts';
import { activityInsert } from './sql-activity.ts';
import type { SqlCondition } from './sql-activity.ts';
import {
  numberColumn,
  optionalNumberColumn,
  optionalTextColumn,
  textColumn,
} from './sql-database.ts';
import type {
  SqlDatabase,
  SqlRow,
  SqlStatement,
  SqlValue,
} from './sql-database.ts';
import { noAttachedDocuments } from './sql-document-repository.ts';
import { toExpenseRecord } from './sql-expense-repository.ts';
import { softDeleteStatements } from './sql-lifecycle-repository.ts';
import type { SqlResourceLifecycle } from './sql-lifecycle-repository.ts';

const MAINTENANCE_RECORD_TYPE = ActivityResourceEnum.MAINTENANCE;

const MAINTENANCE_COLUMNS = `
  SELECT id, account_id, property_id, title, description, status, reported_date,
    planned_date, completed_date, estimated_amount, created_at, updated_at
  FROM maintenance
`;

const MAINTENANCE_MATCH_SQL = 'account_id = ? AND id = ?';

const ACTIVE_MAINTENANCE_SQL = `${MAINTENANCE_MATCH_SQL} AND deleted_at IS NULL`;

const SELECT_MAINTENANCE_SQL = `${MAINTENANCE_COLUMNS} WHERE ${ACTIVE_MAINTENANCE_SQL}`;

const LIST_ORDER_SQL = 'ORDER BY reported_date DESC, created_at DESC, id';

const PROPERTY_FILTER_SQL = 'property_id = ?';

const STATUS_FILTER_SQL = 'status = ?';

const PROPERTY_MAINTENANCE_SQL =
  'account_id = ? AND property_id = ? AND deleted_at IS NULL';

const SELECT_PROPERTY_MAINTENANCE_SQL = `SELECT EXISTS (SELECT 1 FROM maintenance WHERE ${PROPERTY_MAINTENANCE_SQL}) AS found`;

const OPEN_PROPERTY_SQL = `
  EXISTS (
    SELECT 1 FROM properties
    WHERE account_id = ? AND id = ? AND deleted_at IS NULL AND archived_at IS NULL
  )
`;

const INSERT_MAINTENANCE_SQL = `
  INSERT INTO maintenance
    (id, account_id, property_id, title, description, status, reported_date,
     planned_date, completed_date, estimated_amount, created_at, updated_at)
  SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
  WHERE
`;

const UPDATE_MAINTENANCE_SQL = `
  UPDATE maintenance
  SET title = ?, description = ?, status = ?, reported_date = ?, planned_date = ?,
    completed_date = ?, estimated_amount = ?, updated_at = ?
  WHERE ${ACTIVE_MAINTENANCE_SQL} AND status = ?
`;

const DELETE_MAINTENANCE_SQL = `UPDATE maintenance SET deleted_at = ? WHERE ${ACTIVE_MAINTENANCE_SQL} AND`;

const RESTORE_MAINTENANCE_SQL = `UPDATE maintenance SET deleted_at = NULL WHERE ${MAINTENANCE_MATCH_SQL} AND`;

const PURGE_MAINTENANCE_SQL = `DELETE FROM maintenance WHERE ${MAINTENANCE_MATCH_SQL} AND`;

const LINK_MATCH_SQL = 'account_id = ? AND expense_id = ?';

const SELECT_LINK_SQL = `SELECT maintenance_id FROM maintenance_expenses WHERE ${LINK_MATCH_SQL}`;

// Both sides exist, are not deleted, and belong to the same property; the expense has no link yet.
const LINKABLE_SQL = `
  EXISTS (
    SELECT 1 FROM maintenance
    WHERE ${ACTIVE_MAINTENANCE_SQL} AND property_id = ?
  )
  AND EXISTS (
    SELECT 1 FROM expenses
    WHERE account_id = ? AND id = ? AND deleted_at IS NULL AND property_id = ?
  )
  AND NOT EXISTS (SELECT 1 FROM maintenance_expenses WHERE ${LINK_MATCH_SQL})
`;

const INSERT_LINK_SQL = `
  INSERT INTO maintenance_expenses (account_id, maintenance_id, expense_id, linked_at)
  SELECT ?, ?, ?, ?
  WHERE
`;

const LINKED_SQL = `
  EXISTS (
    SELECT 1 FROM maintenance_expenses
    WHERE ${LINK_MATCH_SQL} AND maintenance_id = ?
  )
  AND EXISTS (SELECT 1 FROM maintenance WHERE ${ACTIVE_MAINTENANCE_SQL})
`;

const DELETE_LINK_SQL = `
  DELETE FROM maintenance_expenses
  WHERE ${LINK_MATCH_SQL} AND maintenance_id = ?
    AND EXISTS (SELECT 1 FROM maintenance WHERE ${ACTIVE_MAINTENANCE_SQL})
`;

const SELECT_LINKED_EXPENSES_SQL = `
  SELECT expenses.id, expenses.account_id, expenses.property_id, expenses.category,
    expenses.expense_date, expenses.amount, expenses.description,
    expenses.created_at, expenses.updated_at, links.maintenance_id
  FROM maintenance_expenses AS links
  JOIN expenses
    ON expenses.account_id = links.account_id AND expenses.id = links.expense_id
  WHERE links.account_id = ? AND expenses.deleted_at IS NULL
`;

const LINK_RECORD_FILTER_SQL = 'AND links.maintenance_id = ?';

const LINKED_ORDER_SQL =
  'ORDER BY expenses.expense_date DESC, expenses.created_at DESC, expenses.id';

const AND_SEPARATOR = ' AND ';

const TRUE_FLAG = 1;

/**
 * Holds only while the property has no maintenance record that is not deleted.
 * The deletion of a property includes it so that a record added at the same
 * moment still stops the deletion.
 */
export function noActiveMaintenance(
  accountId: string,
  propertyId: string,
): SqlCondition {
  return {
    sql: `NOT EXISTS (SELECT 1 FROM maintenance WHERE ${PROPERTY_MAINTENANCE_SQL})`,
    values: [accountId, propertyId],
  };
}

function all(conditions: SqlCondition[]): SqlCondition {
  return {
    sql: conditions.map((condition) => condition.sql).join(AND_SEPARATOR),
    values: conditions.flatMap((condition) => condition.values),
  };
}

function maintenanceActive(accountId: string, id: string): SqlCondition {
  return {
    sql: `EXISTS (SELECT 1 FROM maintenance WHERE ${ACTIVE_MAINTENANCE_SQL})`,
    values: [accountId, id],
  };
}

function conditional(
  sql: string,
  values: SqlValue[],
  condition: SqlCondition,
): SqlStatement {
  return {
    sql: `${sql} ${condition.sql}`,
    values: [...values, ...condition.values],
  };
}

function toRecord(row: SqlRow): MaintenanceRecord {
  const status = textColumn(row, 'status');

  if (!isMaintenanceStatus(status)) {
    throw new Error('Unexpected stored maintenance status');
  }

  return {
    accountId: textColumn(row, 'account_id'),
    completedDate: optionalTextColumn(row, 'completed_date'),
    createdAt: textColumn(row, 'created_at'),
    description: optionalTextColumn(row, 'description'),
    estimatedAmount: optionalNumberColumn(row, 'estimated_amount'),
    id: textColumn(row, 'id'),
    plannedDate: optionalTextColumn(row, 'planned_date'),
    propertyId: textColumn(row, 'property_id'),
    reportedDate: textColumn(row, 'reported_date'),
    status,
    title: textColumn(row, 'title'),
    updatedAt: textColumn(row, 'updated_at'),
  };
}

export const MAINTENANCE_LIFECYCLES: SqlResourceLifecycle[] = [
  {
    purge: (item, condition) => [
      conditional(
        PURGE_MAINTENANCE_SQL,
        [item.accountId, item.resourceId],
        condition,
      ),
    ],
    resourceType: ActivityResourceEnum.MAINTENANCE,
    restore: (item, condition) => [
      conditional(
        RESTORE_MAINTENANCE_SQL,
        [item.accountId, item.resourceId],
        condition,
      ),
    ],
  },
];

export function createSqlMaintenanceRepository(
  database: SqlDatabase,
): MaintenanceRepository {
  async function changedLast(statements: SqlStatement[]): Promise<boolean> {
    const changes = await database.batch(statements);

    return changes[changes.length - 1] === 1;
  }

  return {
    async find(accountId, id) {
      const rows = await database.query({
        sql: SELECT_MAINTENANCE_SQL,
        values: [accountId, id],
      });

      return rows.length > 0 ? toRecord(rows[0]) : null;
    },

    async findLink(accountId, expenseId) {
      const rows = await database.query({
        sql: SELECT_LINK_SQL,
        values: [accountId, expenseId],
      });

      return rows.length > 0 ? textColumn(rows[0], 'maintenance_id') : null;
    },

    async hasActive(accountId, propertyId) {
      const rows = await database.query({
        sql: SELECT_PROPERTY_MAINTENANCE_SQL,
        values: [accountId, propertyId],
      });

      return numberColumn(rows[0], 'found') === TRUE_FLAG;
    },

    insert(record, activity) {
      const openProperty: SqlCondition = {
        sql: OPEN_PROPERTY_SQL,
        values: [record.accountId, record.propertyId],
      };

      return changedLast([
        activityInsert(activity, openProperty),
        conditional(
          INSERT_MAINTENANCE_SQL,
          [
            record.id,
            record.accountId,
            record.propertyId,
            record.title,
            record.description,
            record.status,
            record.reportedDate,
            record.plannedDate,
            record.completedDate,
            record.estimatedAmount,
            record.createdAt,
            record.updatedAt,
          ],
          openProperty,
        ),
      ]);
    },

    linkExpense(link, activity) {
      const linkable: SqlCondition = {
        sql: LINKABLE_SQL,
        values: [
          link.accountId,
          link.maintenanceId,
          link.propertyId,
          link.accountId,
          link.expenseId,
          link.propertyId,
          link.accountId,
          link.expenseId,
        ],
      };

      return changedLast([
        activityInsert(activity, linkable),
        conditional(
          INSERT_LINK_SQL,
          [link.accountId, link.maintenanceId, link.expenseId, link.linkedAt],
          linkable,
        ),
      ]);
    },

    async list(accountId, filter) {
      const filters: [string, string | null][] = [
        [PROPERTY_FILTER_SQL, filter.propertyId],
        [STATUS_FILTER_SQL, filter.status],
      ];

      const applied = filters.flatMap(([sql, value]) =>
        value === null ? [] : [{ sql, value }],
      );

      const rows = await database.query({
        sql: `
          ${MAINTENANCE_COLUMNS}
          WHERE ${['account_id = ? AND deleted_at IS NULL', ...applied.map(({ sql }) => sql)].join(AND_SEPARATOR)}
          ${LIST_ORDER_SQL}
        `,
        values: [accountId, ...applied.map(({ value }) => value)],
      });

      return rows.map(toRecord);
    },

    async listExpenses(accountId, maintenanceId) {
      const rows = await database.query({
        sql: `
          ${SELECT_LINKED_EXPENSES_SQL}
          ${maintenanceId === null ? '' : LINK_RECORD_FILTER_SQL}
          ${LINKED_ORDER_SQL}
        `,
        values:
          maintenanceId === null ? [accountId] : [accountId, maintenanceId],
      });

      return rows.map((row) => ({
        expense: toExpenseRecord(row),
        maintenanceId: textColumn(row, 'maintenance_id'),
      }));
    },

    softDelete(deletion) {
      const { activity, item } = deletion;

      const noDocuments = noAttachedDocuments(
        item.accountId,
        MAINTENANCE_RECORD_TYPE,
        item.resourceId,
      );

      return changedLast([
        ...softDeleteStatements(
          item,
          activity,
          all([
            maintenanceActive(item.accountId, item.resourceId),
            noDocuments,
          ]),
        ),
        conditional(
          DELETE_MAINTENANCE_SQL,
          [item.deletedAt, item.accountId, item.resourceId],
          noDocuments,
        ),
      ]);
    },

    unlinkExpense(accountId, maintenanceId, expenseId, activity) {
      return changedLast([
        activityInsert(activity, {
          sql: LINKED_SQL,
          values: [
            accountId,
            expenseId,
            maintenanceId,
            accountId,
            maintenanceId,
          ],
        }),
        {
          sql: DELETE_LINK_SQL,
          values: [
            accountId,
            expenseId,
            maintenanceId,
            accountId,
            maintenanceId,
          ],
        },
      ]);
    },

    update(record, previousStatus, activity) {
      return changedLast([
        activityInsert(activity, {
          sql: `EXISTS (SELECT 1 FROM maintenance WHERE ${ACTIVE_MAINTENANCE_SQL} AND status = ?)`,
          values: [record.accountId, record.id, previousStatus],
        }),
        {
          sql: UPDATE_MAINTENANCE_SQL,
          values: [
            record.title,
            record.description,
            record.status,
            record.reportedDate,
            record.plannedDate,
            record.completedDate,
            record.estimatedAmount,
            record.updatedAt,
            record.accountId,
            record.id,
            previousStatus,
          ],
        },
      ]);
    },
  };
}
