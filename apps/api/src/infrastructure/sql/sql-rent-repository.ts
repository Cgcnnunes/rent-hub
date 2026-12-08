import {
  DEPOSIT_MOVEMENT_KINDS,
  RENT_CHANGE_STATUSES,
  RENT_HISTORY_ACTIONS,
  RENT_HISTORY_SUBJECTS,
} from '@rent-hub/contracts';
import type {
  DatePeriod,
  DepositMovement,
  RentChange,
  RentHistoryEntry,
  RentSchedule,
} from '@rent-hub/contracts';

import {
  DEPOSIT_MOVEMENT_RESOURCE,
  EXPECTED_RENT_RESOURCE,
  RENT_RECEIPT_RESOURCE,
} from '../../application/activity.ts';
import type {
  AllocationRecord,
  ExpectedRentRecord,
  LedgerChange,
  LedgerOperation,
  LedgerRecord,
  ReceiptRecord,
  ReductionRecord,
  RentRepository,
  RentResource,
} from '../../application/rent/ports.ts';
import { isRentFrequency } from '../../domain/contracts.ts';
import { isPaymentMethod } from '../../domain/rent.ts';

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
import { softDeleteStatements } from './sql-lifecycle-repository.ts';
import type { SqlResourceLifecycle } from './sql-lifecycle-repository.ts';

const FIRST_VERSION = 0;

const ONE_CONTRACT_SQL = 'AND contract_id = ?';

const ONE_EXPECTED_CONTRACT_SQL = 'AND e.contract_id = ?';

const ONE_RECEIPT_CONTRACT_SQL = 'AND r.contract_id = ?';

const SELECT_VERSIONS_SQL =
  'SELECT contract_id, version FROM rent_ledgers WHERE account_id = ?';

const SELECT_EXPECTED_SQL = `
  SELECT id, contract_id, period_start, period_end, due_date, amount, note, created_at,
    updated_at, deleted_at
  FROM expected_rents
  WHERE account_id = ?
`;

const EXPECTED_ORDER_SQL = 'ORDER BY due_date, period_start, id';

const SELECT_RECEIPTS_SQL = `
  SELECT id, contract_id, received_date, amount, method, note, created_at, updated_at
  FROM rent_receipts
  WHERE account_id = ? AND deleted_at IS NULL
`;

const RECEIPT_ORDER_SQL = 'ORDER BY received_date, created_at, id';

const SELECT_ALLOCATIONS_SQL = `
  SELECT r.contract_id, a.receipt_id, a.expected_rent_id, a.amount
  FROM rent_allocations a
  JOIN rent_receipts r ON r.account_id = a.account_id AND r.id = a.receipt_id
  WHERE a.account_id = ?
`;

const ALLOCATION_ORDER_SQL = 'ORDER BY a.created_at, a.expected_rent_id';

const SELECT_REDUCTIONS_SQL = `
  SELECT e.contract_id, d.id, d.expected_rent_id, d.amount, d.explanation, d.created_at,
    d.updated_at
  FROM rent_reductions d
  JOIN expected_rents e ON e.account_id = d.account_id AND e.id = d.expected_rent_id
  WHERE d.account_id = ?
`;

const REDUCTION_ORDER_SQL = 'ORDER BY d.created_at, d.id';

const SELECT_SUPPRESSIONS_SQL = `
  SELECT contract_id, period_start, period_end
  FROM rent_period_suppressions
  WHERE account_id = ?
`;

const SUPPRESSION_ORDER_SQL = 'ORDER BY period_start, period_end';

const SELECT_SCHEDULES_SQL = `
  SELECT contract_id, frequency, amount, due_day, due_weekday, due_month, automatic, updated_at
  FROM rent_schedules
  WHERE account_id = ?
`;

const SELECT_DEPOSITS_SQL = `
  SELECT id, contract_id, kind, movement_date, amount, explanation, created_at, updated_at
  FROM deposit_movements
  WHERE account_id = ? AND deleted_at IS NULL
`;

const DEPOSIT_ORDER_SQL = 'ORDER BY movement_date, created_at, id';

const SELECT_RENT_CHANGES_SQL = `
  SELECT id, contract_id, new_amount, effective_date, notice_sent_date, note, status,
    previous_amount, applied_at, cancelled_at, created_at, updated_at
  FROM rent_changes
  WHERE account_id = ?
`;

const RENT_CHANGE_ORDER_SQL = 'ORDER BY effective_date, created_at, id';

const SELECT_REQUEST_KEY_SQL = `
  SELECT contract_id, fingerprint, created_at
  FROM rent_request_keys
  WHERE account_id = ? AND request_key = ?
`;

const AUTOMATIC = 1;

const MANUAL = 0;

const SELECT_HISTORY_SQL = `
  SELECT id, subject_type, subject_id, related_id, action, amount_before, amount_after,
    date_before, date_after, actor_user_id, occurred_at
  FROM rent_history
  WHERE account_id = ? AND contract_id = ?
  ORDER BY occurred_at DESC, id DESC
`;

const CONTRACT_OF_SQL: Record<RentResource, string> = {
  expected:
    'SELECT contract_id FROM expected_rents WHERE account_id = ? AND id = ? AND deleted_at IS NULL',
  receipt:
    'SELECT contract_id FROM rent_receipts WHERE account_id = ? AND id = ? AND deleted_at IS NULL',
  deposit:
    'SELECT contract_id FROM deposit_movements WHERE account_id = ? AND id = ? AND deleted_at IS NULL',
  rent_change:
    'SELECT contract_id FROM rent_changes WHERE account_id = ? AND id = ?',
  reduction: `
    SELECT e.contract_id
    FROM rent_reductions d
    JOIN expected_rents e ON e.account_id = d.account_id AND e.id = d.expected_rent_id
    WHERE d.account_id = ? AND d.id = ?
  `,
};

// A contract gets its ledger row with the first change; later changes leave it alone.
const ENSURE_LEDGER_SQL = `
  INSERT INTO rent_ledgers (account_id, contract_id, version)
  SELECT ?, ?, ${FIRST_VERSION}
  WHERE NOT EXISTS (SELECT 1 FROM rent_ledgers WHERE contract_id = ?)
    AND EXISTS (SELECT 1 FROM contracts WHERE account_id = ? AND id = ?)
`;

const CURRENT_SQL = `
  EXISTS (
    SELECT 1 FROM rent_ledgers l
    JOIN contracts c ON c.account_id = l.account_id AND c.id = l.contract_id
    WHERE l.account_id = ? AND l.contract_id = ? AND l.version = ?
      AND c.status = 'signed' AND c.deleted_at IS NULL
  )
`;

const RAISE_VERSION_SQL = `
  UPDATE rent_ledgers SET version = version + 1
  WHERE account_id = ? AND contract_id = ? AND
`;

const INSERT_EXPECTED_SQL = `
  INSERT INTO expected_rents
    (id, account_id, contract_id, period_start, period_end, due_date, amount, note,
     created_at, updated_at)
  SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
  WHERE
`;

const UPDATE_EXPECTED_SQL = `
  UPDATE expected_rents
  SET period_start = ?, period_end = ?, due_date = ?, amount = ?, note = ?, updated_at = ?
  WHERE account_id = ? AND id = ? AND deleted_at IS NULL AND
`;

const INSERT_RECEIPT_SQL = `
  INSERT INTO rent_receipts
    (id, account_id, contract_id, received_date, amount, method, note, created_at, updated_at)
  SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
  WHERE
`;

const UPDATE_RECEIPT_SQL = `
  UPDATE rent_receipts
  SET received_date = ?, amount = ?, method = ?, note = ?, updated_at = ?
  WHERE account_id = ? AND id = ? AND deleted_at IS NULL AND
`;

const DELETE_ALLOCATIONS_SQL =
  'DELETE FROM rent_allocations WHERE account_id = ? AND receipt_id = ? AND';

const INSERT_ALLOCATION_SQL = `
  INSERT INTO rent_allocations (account_id, receipt_id, expected_rent_id, amount, created_at)
  SELECT ?, ?, ?, ?, ?
  WHERE
`;

const INSERT_REDUCTION_SQL = `
  INSERT INTO rent_reductions
    (id, account_id, expected_rent_id, amount, explanation, created_at, updated_at)
  SELECT ?, ?, ?, ?, ?, ?, ?
  WHERE
`;

const UPDATE_REDUCTION_SQL = `
  UPDATE rent_reductions SET amount = ?, explanation = ?, updated_at = ?
  WHERE account_id = ? AND id = ? AND
`;

const DELETE_REDUCTION_SQL =
  'DELETE FROM rent_reductions WHERE account_id = ? AND id = ? AND';

const DELETE_SUPPRESSION_SQL = `
  DELETE FROM rent_period_suppressions
  WHERE account_id = ? AND contract_id = ? AND period_start = ? AND period_end = ? AND
`;

// One statement for any number of rows keeps a generated schedule within one small batch.
const INSERT_EXPECTED_MANY_SQL = `
  INSERT INTO expected_rents
    (id, account_id, contract_id, period_start, period_end, due_date, amount, note,
     created_at, updated_at)
  SELECT json_extract(value, '$.id'), ?, ?, json_extract(value, '$.startDate'),
    json_extract(value, '$.endDate'), json_extract(value, '$.dueDate'),
    json_extract(value, '$.amount'), json_extract(value, '$.note'),
    json_extract(value, '$.createdAt'), json_extract(value, '$.updatedAt')
  FROM json_each(?)
  WHERE
`;

const INSERT_HISTORY_SQL = `
  INSERT INTO rent_history
    (id, account_id, contract_id, subject_type, subject_id, related_id, action,
     amount_before, amount_after, date_before, date_after, actor_user_id, occurred_at)
  SELECT json_extract(value, '$.id'), ?, ?, json_extract(value, '$.subjectType'),
    json_extract(value, '$.subjectId'), json_extract(value, '$.relatedId'),
    json_extract(value, '$.action'), json_extract(value, '$.amountBefore'),
    json_extract(value, '$.amountAfter'), json_extract(value, '$.dateBefore'),
    json_extract(value, '$.dateAfter'), json_extract(value, '$.actorUserId'),
    json_extract(value, '$.occurredAt')
  FROM json_each(?)
  WHERE
`;

const INSERT_DEPOSIT_SQL = `
  INSERT INTO deposit_movements
    (id, account_id, contract_id, kind, movement_date, amount, explanation, created_at,
     updated_at)
  SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
  WHERE
`;

const UPDATE_DEPOSIT_SQL = `
  UPDATE deposit_movements SET movement_date = ?, amount = ?, explanation = ?, updated_at = ?
  WHERE account_id = ? AND id = ? AND deleted_at IS NULL AND
`;

const INSERT_RENT_CHANGE_SQL = `
  INSERT INTO rent_changes
    (id, account_id, contract_id, new_amount, effective_date, notice_sent_date, note, status,
     previous_amount, applied_at, cancelled_at, created_at, updated_at)
  SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
  WHERE
`;

const UPDATE_RENT_CHANGE_SQL = `
  UPDATE rent_changes
  SET new_amount = ?, effective_date = ?, notice_sent_date = ?, note = ?, status = ?,
    previous_amount = ?, applied_at = ?, cancelled_at = ?, updated_at = ?
  WHERE account_id = ? AND id = ? AND
`;

// One statement for every entry a rent change touches.
const UPDATE_EXPECTED_AMOUNTS_SQL = `
  UPDATE expected_rents SET amount = ?, updated_at = ?
  WHERE account_id = ? AND contract_id = ? AND deleted_at IS NULL
    AND id IN (SELECT value FROM json_each(?)) AND
`;

const DELETE_SCHEDULE_SQL =
  'DELETE FROM rent_schedules WHERE account_id = ? AND contract_id = ? AND';

const INSERT_SCHEDULE_SQL = `
  INSERT INTO rent_schedules
    (account_id, contract_id, frequency, amount, due_day, due_weekday, due_month, automatic,
     updated_at)
  SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
  WHERE
`;

const SET_AUTOMATIC_SQL = `
  UPDATE rent_schedules SET automatic = ?, updated_at = ?
  WHERE account_id = ? AND contract_id = ? AND
`;

const DELETE_EXPIRED_KEYS_SQL =
  'DELETE FROM rent_request_keys WHERE account_id = ? AND created_at < ? AND';

const INSERT_REQUEST_KEY_SQL = `
  INSERT INTO rent_request_keys (account_id, request_key, contract_id, fingerprint, created_at)
  SELECT ?, ?, ?, ?, ?
  WHERE
`;

const SOFT_DELETE_SQL: Record<
  'delete_deposit' | 'delete_expected' | 'delete_receipt',
  string
> = {
  delete_deposit:
    'UPDATE deposit_movements SET deleted_at = ? WHERE account_id = ? AND id = ? AND deleted_at IS NULL AND',
  delete_expected:
    'UPDATE expected_rents SET deleted_at = ? WHERE account_id = ? AND id = ? AND deleted_at IS NULL AND',
  delete_receipt:
    'UPDATE rent_receipts SET deleted_at = ? WHERE account_id = ? AND id = ? AND deleted_at IS NULL AND',
};

// The period outlives the purged entry so that generation does not bring it back unasked.
const SUPPRESS_PERIOD_SQL = `
  INSERT OR IGNORE INTO rent_period_suppressions
    (account_id, contract_id, period_start, period_end, created_at)
  SELECT account_id, contract_id, period_start, period_end, ?
  FROM expected_rents
  WHERE account_id = ? AND id = ? AND
`;

const PURGE_HISTORY_SQL = `
  DELETE FROM rent_history
  WHERE account_id = ? AND (subject_id = ? OR related_id = ?) AND
`;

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

function toSchedule(row: SqlRow): RentSchedule | null {
  const frequency = textColumn(row, 'frequency');

  if (!isRentFrequency(frequency)) return null;

  return {
    amount: numberColumn(row, 'amount'),
    automatic: numberColumn(row, 'automatic') === AUTOMATIC,
    dueDay: optionalNumberColumn(row, 'due_day'),
    dueMonth: numberColumn(row, 'due_month'),
    dueWeekday: optionalNumberColumn(row, 'due_weekday'),
    frequency,
    updatedAt: textColumn(row, 'updated_at'),
  };
}

function toDeposit(row: SqlRow): DepositMovement[] {
  const kind = DEPOSIT_MOVEMENT_KINDS.find(
    (candidate) => candidate === row.kind,
  );

  if (!kind) return [];

  return [
    {
      amount: numberColumn(row, 'amount'),
      createdAt: textColumn(row, 'created_at'),
      date: textColumn(row, 'movement_date'),
      explanation: optionalTextColumn(row, 'explanation'),
      id: textColumn(row, 'id'),
      kind,
      updatedAt: textColumn(row, 'updated_at'),
    },
  ];
}

function toRentChange(row: SqlRow): RentChange[] {
  const status = RENT_CHANGE_STATUSES.find(
    (candidate) => candidate === row.status,
  );

  if (!status) return [];

  return [
    {
      appliedAt: optionalTextColumn(row, 'applied_at'),
      cancelledAt: optionalTextColumn(row, 'cancelled_at'),
      createdAt: textColumn(row, 'created_at'),
      effectiveDate: textColumn(row, 'effective_date'),
      id: textColumn(row, 'id'),
      newAmount: numberColumn(row, 'new_amount'),
      note: optionalTextColumn(row, 'note'),
      noticeSentDate: optionalTextColumn(row, 'notice_sent_date'),
      previousAmount: optionalNumberColumn(row, 'previous_amount'),
      status,
      updatedAt: textColumn(row, 'updated_at'),
    },
  ];
}

function toPeriod(row: SqlRow): DatePeriod {
  return {
    endDate: textColumn(row, 'period_end'),
    startDate: textColumn(row, 'period_start'),
  };
}

function toExpected(row: SqlRow): ExpectedRentRecord {
  return {
    ...toPeriod(row),
    amount: numberColumn(row, 'amount'),
    createdAt: textColumn(row, 'created_at'),
    dueDate: textColumn(row, 'due_date'),
    id: textColumn(row, 'id'),
    note: optionalTextColumn(row, 'note'),
    updatedAt: textColumn(row, 'updated_at'),
  };
}

function toReceipt(row: SqlRow): ReceiptRecord {
  const method = optionalTextColumn(row, 'method');

  return {
    amount: numberColumn(row, 'amount'),
    createdAt: textColumn(row, 'created_at'),
    id: textColumn(row, 'id'),
    method: isPaymentMethod(method) ? method : null,
    note: optionalTextColumn(row, 'note'),
    receivedDate: textColumn(row, 'received_date'),
    updatedAt: textColumn(row, 'updated_at'),
  };
}

function toAllocation(row: SqlRow): AllocationRecord {
  return {
    amount: numberColumn(row, 'amount'),
    expectedRentId: textColumn(row, 'expected_rent_id'),
    receiptId: textColumn(row, 'receipt_id'),
  };
}

function toReduction(row: SqlRow): ReductionRecord {
  return {
    amount: numberColumn(row, 'amount'),
    createdAt: textColumn(row, 'created_at'),
    expectedRentId: textColumn(row, 'expected_rent_id'),
    explanation: textColumn(row, 'explanation'),
    id: textColumn(row, 'id'),
    updatedAt: textColumn(row, 'updated_at'),
  };
}

function toHistory(row: SqlRow): RentHistoryEntry[] {
  const action = RENT_HISTORY_ACTIONS.find(
    (candidate) => candidate === row.action,
  );

  const subjectType = RENT_HISTORY_SUBJECTS.find(
    (candidate) => candidate === row.subject_type,
  );

  if (!action || !subjectType) return [];

  return [
    {
      action,
      actorUserId: optionalTextColumn(row, 'actor_user_id'),
      amountAfter: optionalNumberColumn(row, 'amount_after'),
      amountBefore: optionalNumberColumn(row, 'amount_before'),
      dateAfter: optionalTextColumn(row, 'date_after'),
      dateBefore: optionalTextColumn(row, 'date_before'),
      id: textColumn(row, 'id'),
      occurredAt: textColumn(row, 'occurred_at'),
      relatedId: optionalTextColumn(row, 'related_id'),
      subjectId: textColumn(row, 'subject_id'),
      subjectType,
    },
  ];
}

function emptyLedger(): LedgerRecord {
  return {
    allocations: [],
    deletedPeriods: [],
    deposits: [],
    expected: [],
    receipts: [],
    rentChanges: [],
    reductions: [],
    schedule: null,
    suppressedPeriods: [],
    version: FIRST_VERSION,
  };
}

function operationStatements(
  change: LedgerChange,
  operation: LedgerOperation,
  condition: SqlCondition,
): SqlStatement[] {
  const { accountId, contractId } = change;

  switch (operation.kind) {
    case 'delete_deposit':
    case 'delete_expected':
    case 'delete_receipt':
      return [
        conditional(
          SOFT_DELETE_SQL[operation.kind],
          [operation.deletedAt, accountId, operation.id],
          condition,
        ),
      ];
    case 'delete_reduction':
      return [
        conditional(DELETE_REDUCTION_SQL, [accountId, operation.id], condition),
      ];
    case 'insert_deposit': {
      const { record } = operation;

      return [
        conditional(
          INSERT_DEPOSIT_SQL,
          [
            record.id,
            accountId,
            contractId,
            record.kind,
            record.date,
            record.amount,
            record.explanation,
            record.createdAt,
            record.updatedAt,
          ],
          condition,
        ),
      ];
    }
    case 'insert_rent_change': {
      const { record } = operation;

      return [
        conditional(
          INSERT_RENT_CHANGE_SQL,
          [
            record.id,
            accountId,
            contractId,
            record.newAmount,
            record.effectiveDate,
            record.noticeSentDate,
            record.note,
            record.status,
            record.previousAmount,
            record.appliedAt,
            record.cancelledAt,
            record.createdAt,
            record.updatedAt,
          ],
          condition,
        ),
      ];
    }
    case 'update_deposit': {
      const { record } = operation;

      return [
        conditional(
          UPDATE_DEPOSIT_SQL,
          [
            record.date,
            record.amount,
            record.explanation,
            record.updatedAt,
            accountId,
            record.id,
          ],
          condition,
        ),
      ];
    }
    case 'update_expected_amounts':
      return [
        conditional(
          UPDATE_EXPECTED_AMOUNTS_SQL,
          [
            operation.amount,
            operation.updatedAt,
            accountId,
            contractId,
            JSON.stringify(operation.ids),
          ],
          condition,
        ),
      ];
    case 'update_rent_change': {
      const { record } = operation;

      return [
        conditional(
          UPDATE_RENT_CHANGE_SQL,
          [
            record.newAmount,
            record.effectiveDate,
            record.noticeSentDate,
            record.note,
            record.status,
            record.previousAmount,
            record.appliedAt,
            record.cancelledAt,
            record.updatedAt,
            accountId,
            record.id,
          ],
          condition,
        ),
      ];
    }
    case 'insert_expected': {
      const { record } = operation;

      return [
        conditional(
          INSERT_EXPECTED_SQL,
          [
            record.id,
            accountId,
            contractId,
            record.startDate,
            record.endDate,
            record.dueDate,
            record.amount,
            record.note,
            record.createdAt,
            record.updatedAt,
          ],
          condition,
        ),
      ];
    }
    case 'insert_expected_many':
      return [
        conditional(
          INSERT_EXPECTED_MANY_SQL,
          [accountId, contractId, JSON.stringify(operation.records)],
          condition,
        ),
      ];
    case 'insert_request_key':
      return [
        conditional(
          DELETE_EXPIRED_KEYS_SQL,
          [accountId, operation.expiredBefore],
          condition,
        ),
        conditional(
          INSERT_REQUEST_KEY_SQL,
          [
            accountId,
            operation.key,
            contractId,
            operation.fingerprint,
            operation.createdAt,
          ],
          condition,
        ),
      ];
    case 'insert_receipt': {
      const { record } = operation;

      return [
        conditional(
          INSERT_RECEIPT_SQL,
          [
            record.id,
            accountId,
            contractId,
            record.receivedDate,
            record.amount,
            record.method,
            record.note,
            record.createdAt,
            record.updatedAt,
          ],
          condition,
        ),
      ];
    }
    case 'insert_reduction': {
      const { record } = operation;

      return [
        conditional(
          INSERT_REDUCTION_SQL,
          [
            record.id,
            accountId,
            record.expectedRentId,
            record.amount,
            record.explanation,
            record.createdAt,
            record.updatedAt,
          ],
          condition,
        ),
      ];
    }
    case 'remove_suppression':
      return [
        conditional(
          DELETE_SUPPRESSION_SQL,
          [
            accountId,
            contractId,
            operation.period.startDate,
            operation.period.endDate,
          ],
          condition,
        ),
      ];
    case 'save_schedule': {
      const { record } = operation;

      return [
        conditional(DELETE_SCHEDULE_SQL, [accountId, contractId], condition),
        conditional(
          INSERT_SCHEDULE_SQL,
          [
            accountId,
            contractId,
            record.frequency,
            record.amount,
            record.dueDay,
            record.dueWeekday,
            record.dueMonth,
            record.automatic ? AUTOMATIC : MANUAL,
            record.updatedAt,
          ],
          condition,
        ),
      ];
    }
    case 'set_schedule_automatic':
      return [
        conditional(
          SET_AUTOMATIC_SQL,
          [
            operation.automatic ? AUTOMATIC : MANUAL,
            operation.updatedAt,
            accountId,
            contractId,
          ],
          condition,
        ),
      ];
    case 'replace_allocations':
      return [
        conditional(
          DELETE_ALLOCATIONS_SQL,
          [accountId, operation.receiptId],
          condition,
        ),
        ...operation.allocations.map((allocation) =>
          conditional(
            INSERT_ALLOCATION_SQL,
            [
              accountId,
              allocation.receiptId,
              allocation.expectedRentId,
              allocation.amount,
              change.activity.occurredAt,
            ],
            condition,
          ),
        ),
      ];
    case 'update_expected': {
      const { record } = operation;

      return [
        conditional(
          UPDATE_EXPECTED_SQL,
          [
            record.startDate,
            record.endDate,
            record.dueDate,
            record.amount,
            record.note,
            record.updatedAt,
            accountId,
            record.id,
          ],
          condition,
        ),
      ];
    }
    case 'update_receipt': {
      const { record } = operation;

      return [
        conditional(
          UPDATE_RECEIPT_SQL,
          [
            record.receivedDate,
            record.amount,
            record.method,
            record.note,
            record.updatedAt,
            accountId,
            record.id,
          ],
          condition,
        ),
      ];
    }
    case 'update_reduction': {
      const { record } = operation;

      return [
        conditional(
          UPDATE_REDUCTION_SQL,
          [
            record.amount,
            record.explanation,
            record.updatedAt,
            accountId,
            record.id,
          ],
          condition,
        ),
      ];
    }
  }
}

function restoreStatement(table: string): SqlResourceLifecycle['restore'] {
  return (item, condition) => [
    conditional(
      `UPDATE ${table} SET deleted_at = NULL WHERE account_id = ? AND id = ? AND`,
      [item.accountId, item.resourceId],
      condition,
    ),
  ];
}

function purgeHistory(
  accountId: string,
  id: string,
  condition: SqlCondition,
): SqlStatement {
  return conditional(PURGE_HISTORY_SQL, [accountId, id, id], condition);
}

export const RENT_LIFECYCLES: SqlResourceLifecycle[] = [
  {
    purge: (item, condition) => [
      conditional(
        SUPPRESS_PERIOD_SQL,
        [item.purgeAfter, item.accountId, item.resourceId],
        condition,
      ),
      purgeHistory(item.accountId, item.resourceId, condition),
      conditional(
        'DELETE FROM expected_rents WHERE account_id = ? AND id = ? AND',
        [item.accountId, item.resourceId],
        condition,
      ),
    ],
    resourceType: EXPECTED_RENT_RESOURCE,
    restore: restoreStatement('expected_rents'),
  },
  {
    purge: (item, condition) => [
      purgeHistory(item.accountId, item.resourceId, condition),
      conditional(
        'DELETE FROM rent_receipts WHERE account_id = ? AND id = ? AND',
        [item.accountId, item.resourceId],
        condition,
      ),
    ],
    resourceType: RENT_RECEIPT_RESOURCE,
    restore: restoreStatement('rent_receipts'),
  },
  {
    purge: (item, condition) => [
      purgeHistory(item.accountId, item.resourceId, condition),
      conditional(
        'DELETE FROM deposit_movements WHERE account_id = ? AND id = ? AND',
        [item.accountId, item.resourceId],
        condition,
      ),
    ],
    resourceType: DEPOSIT_MOVEMENT_RESOURCE,
    restore: restoreStatement('deposit_movements'),
  },
];

export function createSqlRentRepository(database: SqlDatabase): RentRepository {
  async function load(
    accountId: string,
    contractId: string | null,
  ): Promise<Map<string, LedgerRecord>> {
    const values = contractId === null ? [accountId] : [accountId, contractId];

    const filter = (sql: string): string => (contractId === null ? '' : sql);

    const [
      versions,
      expected,
      receipts,
      allocations,
      reductions,
      suppressions,
      schedules,
      deposits,
      rentChanges,
    ] = await Promise.all(
      [
        `${SELECT_VERSIONS_SQL} ${filter(ONE_CONTRACT_SQL)}`,
        `${SELECT_EXPECTED_SQL} ${filter(ONE_CONTRACT_SQL)} ${EXPECTED_ORDER_SQL}`,
        `${SELECT_RECEIPTS_SQL} ${filter(ONE_CONTRACT_SQL)} ${RECEIPT_ORDER_SQL}`,
        `${SELECT_ALLOCATIONS_SQL} ${filter(ONE_RECEIPT_CONTRACT_SQL)} ${ALLOCATION_ORDER_SQL}`,
        `${SELECT_REDUCTIONS_SQL} ${filter(ONE_EXPECTED_CONTRACT_SQL)} ${REDUCTION_ORDER_SQL}`,
        `${SELECT_SUPPRESSIONS_SQL} ${filter(ONE_CONTRACT_SQL)} ${SUPPRESSION_ORDER_SQL}`,
        `${SELECT_SCHEDULES_SQL} ${filter(ONE_CONTRACT_SQL)}`,
        `${SELECT_DEPOSITS_SQL} ${filter(ONE_CONTRACT_SQL)} ${DEPOSIT_ORDER_SQL}`,
        `${SELECT_RENT_CHANGES_SQL} ${filter(ONE_CONTRACT_SQL)} ${RENT_CHANGE_ORDER_SQL}`,
      ].map((sql) => database.query({ sql, values })),
    );

    const ledgers = new Map<string, LedgerRecord>();

    const ledgerOf = (row: SqlRow): LedgerRecord => {
      const id = textColumn(row, 'contract_id');

      const ledger = ledgers.get(id) ?? emptyLedger();

      ledgers.set(id, ledger);

      return ledger;
    };

    for (const row of versions) {
      ledgerOf(row).version = numberColumn(row, 'version');
    }

    for (const row of expected) {
      if (row.deleted_at === null) {
        ledgerOf(row).expected.push(toExpected(row));
      } else {
        ledgerOf(row).deletedPeriods.push({
          ...toPeriod(row),
          expectedRentId: textColumn(row, 'id'),
        });
      }
    }

    for (const row of receipts) ledgerOf(row).receipts.push(toReceipt(row));

    for (const row of allocations) {
      ledgerOf(row).allocations.push(toAllocation(row));
    }

    for (const row of reductions) {
      ledgerOf(row).reductions.push(toReduction(row));
    }

    for (const row of suppressions) {
      ledgerOf(row).suppressedPeriods.push(toPeriod(row));
    }

    for (const row of schedules) ledgerOf(row).schedule = toSchedule(row);

    for (const row of deposits) ledgerOf(row).deposits.push(...toDeposit(row));

    for (const row of rentChanges) {
      ledgerOf(row).rentChanges.push(...toRentChange(row));
    }

    return ledgers;
  }

  return {
    async apply(change) {
      const key = [change.accountId, change.contractId];

      // Every statement reads the state from before the last one, which alone raises the version.
      const condition: SqlCondition = {
        sql: CURRENT_SQL,
        values: [...key, change.expectedVersion],
      };

      const changes = await database.batch([
        {
          sql: ENSURE_LEDGER_SQL,
          values: [...key, change.contractId, ...key],
        },
        ...(change.deletion
          ? softDeleteStatements(
              change.deletion.item,
              change.deletion.activity,
              condition,
            )
          : [activityInsert(change.activity, condition)]),
        ...(change.history.length > 0
          ? [
              conditional(
                INSERT_HISTORY_SQL,
                [...key, JSON.stringify(change.history)],
                condition,
              ),
            ]
          : []),
        ...change.operations.flatMap((operation) =>
          operationStatements(change, operation, condition),
        ),
        conditional(RAISE_VERSION_SQL, key, condition),
      ]);

      return changes[changes.length - 1] === 1;
    },

    async contractOf(accountId, resource, id) {
      const rows = await database.query({
        sql: CONTRACT_OF_SQL[resource],
        values: [accountId, id],
      });

      return rows.length > 0 ? textColumn(rows[0], 'contract_id') : null;
    },

    async history(accountId, contractId) {
      const rows = await database.query({
        sql: SELECT_HISTORY_SQL,
        values: [accountId, contractId],
      });

      return rows.flatMap(toHistory);
    },

    async ledger(accountId, contractId) {
      const ledgers = await load(accountId, contractId);

      return ledgers.get(contractId) ?? emptyLedger();
    },

    ledgers(accountId) {
      return load(accountId, null);
    },

    async requestKey(accountId, key) {
      const rows = await database.query({
        sql: SELECT_REQUEST_KEY_SQL,
        values: [accountId, key],
      });

      if (rows.length === 0) return null;

      return {
        contractId: textColumn(rows[0], 'contract_id'),
        createdAt: textColumn(rows[0], 'created_at'),
        fingerprint: textColumn(rows[0], 'fingerprint'),
      };
    },
  };
}
