import { ActivityResourceEnum } from '@rent-hub/contracts';

import type {
  ExpenseRecord,
  ExpenseRepository,
} from '../../application/expenses/ports.ts';
import { isExpenseCategory } from '../../domain/expenses.ts';
import { activityInsert } from './sql-activity.ts';
import type { SqlCondition } from './sql-activity.ts';
import {
  numberColumn,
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
import { softDeleteStatements } from './sql-lifecycle-repository.ts';
import type { SqlResourceLifecycle } from './sql-lifecycle-repository.ts';

const EXPENSE_RECORD_TYPE = ActivityResourceEnum.EXPENSE;

const EXPENSE_COLUMNS = `
  SELECT id, account_id, property_id, category, expense_date, amount, description,
    request_fingerprint, created_at, updated_at
  FROM expenses
`;

const EXPENSE_MATCH_SQL = 'account_id = ? AND id = ?';

const ACTIVE_EXPENSE_SQL = `${EXPENSE_MATCH_SQL} AND deleted_at IS NULL`;

const SELECT_EXPENSE_SQL = `${EXPENSE_COLUMNS} WHERE ${ACTIVE_EXPENSE_SQL}`;

const REQUEST_KEY_SQL = 'account_id = ? AND request_key = ?';

const SELECT_KEYED_SQL = `${EXPENSE_COLUMNS} WHERE ${REQUEST_KEY_SQL} AND created_at >= ?`;

// A key that no longer counts is taken off its expense so that it can be used again.
const RELEASE_KEY_SQL = `
  UPDATE expenses SET request_key = NULL, request_fingerprint = NULL
  WHERE ${REQUEST_KEY_SQL} AND created_at < ?
`;

const LIST_ORDER_SQL = 'ORDER BY expense_date DESC, created_at DESC, id';

const PROPERTY_FILTER_SQL = 'property_id = ?';

const CATEGORY_FILTER_SQL = 'category = ?';

const FROM_FILTER_SQL = 'expense_date >= ?';

const TO_FILTER_SQL = 'expense_date <= ?';

const PROPERTY_EXPENSES_SQL =
  'account_id = ? AND property_id = ? AND deleted_at IS NULL';

const SELECT_PROPERTY_EXPENSES_SQL = `SELECT EXISTS (SELECT 1 FROM expenses WHERE ${PROPERTY_EXPENSES_SQL}) AS found`;

const OPEN_PROPERTY_SQL = `
  EXISTS (
    SELECT 1 FROM properties
    WHERE account_id = ? AND id = ? AND deleted_at IS NULL AND archived_at IS NULL
  )
`;

const KEY_FREE_SQL = `NOT EXISTS (SELECT 1 FROM expenses WHERE ${REQUEST_KEY_SQL})`;

const INSERT_EXPENSE_SQL = `
  INSERT INTO expenses
    (id, account_id, property_id, category, expense_date, amount, description,
     request_key, request_fingerprint, created_at, updated_at)
  SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
  WHERE
`;

const UPDATE_EXPENSE_SQL = `
  UPDATE expenses
  SET category = ?, expense_date = ?, amount = ?, description = ?, updated_at = ?
  WHERE ${ACTIVE_EXPENSE_SQL}
`;

const DELETE_EXPENSE_SQL = `UPDATE expenses SET deleted_at = ? WHERE ${ACTIVE_EXPENSE_SQL} AND`;

const RESTORE_EXPENSE_SQL = `UPDATE expenses SET deleted_at = NULL WHERE ${EXPENSE_MATCH_SQL} AND`;

const PURGE_EXPENSE_SQL = `DELETE FROM expenses WHERE ${EXPENSE_MATCH_SQL} AND`;

const AND_SEPARATOR = ' AND ';

const TRUE_FLAG = 1;

/**
 * Holds only while the property has no expense that is not deleted. The
 * deletion of a property includes it so that an expense recorded at the same
 * moment still stops the deletion.
 */
export function noActiveExpenses(
  accountId: string,
  propertyId: string,
): SqlCondition {
  return {
    sql: `NOT EXISTS (SELECT 1 FROM expenses WHERE ${PROPERTY_EXPENSES_SQL})`,
    values: [accountId, propertyId],
  };
}

function all(conditions: SqlCondition[]): SqlCondition {
  return {
    sql: conditions.map((condition) => condition.sql).join(AND_SEPARATOR),
    values: conditions.flatMap((condition) => condition.values),
  };
}

function expenseActive(accountId: string, id: string): SqlCondition {
  return {
    sql: `EXISTS (SELECT 1 FROM expenses WHERE ${ACTIVE_EXPENSE_SQL})`,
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

export function toExpenseRecord(row: SqlRow): ExpenseRecord {
  const category = textColumn(row, 'category');

  if (!isExpenseCategory(category)) {
    throw new Error('Unexpected stored expense category');
  }

  return {
    accountId: textColumn(row, 'account_id'),
    amount: numberColumn(row, 'amount'),
    category,
    createdAt: textColumn(row, 'created_at'),
    description: optionalTextColumn(row, 'description'),
    expenseDate: textColumn(row, 'expense_date'),
    id: textColumn(row, 'id'),
    propertyId: textColumn(row, 'property_id'),
    updatedAt: textColumn(row, 'updated_at'),
  };
}

export const EXPENSE_LIFECYCLES: SqlResourceLifecycle[] = [
  {
    purge: (item, condition) => [
      conditional(
        PURGE_EXPENSE_SQL,
        [item.accountId, item.resourceId],
        condition,
      ),
    ],
    resourceType: ActivityResourceEnum.EXPENSE,
    restore: (item, condition) => [
      conditional(
        RESTORE_EXPENSE_SQL,
        [item.accountId, item.resourceId],
        condition,
      ),
    ],
  },
];

export function createSqlExpenseRepository(
  database: SqlDatabase,
): ExpenseRepository {
  async function changedLast(statements: SqlStatement[]): Promise<boolean> {
    const changes = await database.batch(statements);

    return changes[changes.length - 1] === 1;
  }

  return {
    async find(accountId, id) {
      const rows = await database.query({
        sql: SELECT_EXPENSE_SQL,
        values: [accountId, id],
      });

      return rows.length > 0 ? toExpenseRecord(rows[0]) : null;
    },

    async findByRequestKey(accountId, request) {
      const rows = await database.query({
        sql: SELECT_KEYED_SQL,
        values: [accountId, request.key, request.expiredBefore],
      });

      return rows.length > 0
        ? {
            fingerprint: textColumn(rows[0], 'request_fingerprint'),
            record: toExpenseRecord(rows[0]),
          }
        : null;
    },

    async hasActive(accountId, propertyId) {
      const rows = await database.query({
        sql: SELECT_PROPERTY_EXPENSES_SQL,
        values: [accountId, propertyId],
      });

      return numberColumn(rows[0], 'found') === TRUE_FLAG;
    },

    insert(record, request, activity) {
      const openProperty: SqlCondition = {
        sql: OPEN_PROPERTY_SQL,
        values: [record.accountId, record.propertyId],
      };

      const condition = request
        ? all([
            openProperty,
            { sql: KEY_FREE_SQL, values: [record.accountId, request.key] },
          ])
        : openProperty;

      const release: SqlStatement[] = request
        ? [
            {
              sql: RELEASE_KEY_SQL,
              values: [record.accountId, request.key, request.expiredBefore],
            },
          ]
        : [];

      return changedLast([
        ...release,
        activityInsert(activity, condition),
        conditional(
          INSERT_EXPENSE_SQL,
          [
            record.id,
            record.accountId,
            record.propertyId,
            record.category,
            record.expenseDate,
            record.amount,
            record.description,
            request?.key ?? null,
            request?.fingerprint ?? null,
            record.createdAt,
            record.updatedAt,
          ],
          condition,
        ),
      ]);
    },

    async list(accountId, filter) {
      const filters: [string, string | null][] = [
        [PROPERTY_FILTER_SQL, filter.propertyId],
        [CATEGORY_FILTER_SQL, filter.category],
        [FROM_FILTER_SQL, filter.from],
        [TO_FILTER_SQL, filter.to],
      ];

      const applied = filters.flatMap(([sql, value]) =>
        value === null ? [] : [{ sql, value }],
      );

      const rows = await database.query({
        sql: `
          ${EXPENSE_COLUMNS}
          WHERE ${['account_id = ? AND deleted_at IS NULL', ...applied.map(({ sql }) => sql)].join(AND_SEPARATOR)}
          ${LIST_ORDER_SQL}
        `,
        values: [accountId, ...applied.map(({ value }) => value)],
      });

      return rows.map(toExpenseRecord);
    },

    softDelete(deletion) {
      const { activity, item } = deletion;

      const noDocuments = noAttachedDocuments(
        item.accountId,
        EXPENSE_RECORD_TYPE,
        item.resourceId,
      );

      return changedLast([
        ...softDeleteStatements(
          item,
          activity,
          all([expenseActive(item.accountId, item.resourceId), noDocuments]),
        ),
        conditional(
          DELETE_EXPENSE_SQL,
          [item.deletedAt, item.accountId, item.resourceId],
          noDocuments,
        ),
      ]);
    },

    update(record, activity) {
      return changedLast([
        activityInsert(activity, expenseActive(record.accountId, record.id)),
        {
          sql: UPDATE_EXPENSE_SQL,
          values: [
            record.category,
            record.expenseDate,
            record.amount,
            record.description,
            record.updatedAt,
            record.accountId,
            record.id,
          ],
        },
      ]);
    },
  };
}
