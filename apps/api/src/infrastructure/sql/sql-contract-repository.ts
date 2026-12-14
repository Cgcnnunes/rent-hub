import type { ContractConflict, ContractPeriod, DocumentLetterType } from '@rent-hub/contracts';
import {
  ActivityResourceEnum,
  ContractStatusEnum,
  DocumentLetterTypeEnum,
  PetAnswerEnum,
} from '@rent-hub/contracts';

import type {
  ContractChange,
  ContractRecord,
  ContractRepository,
  SignerRecord,
} from '../../application/contracts/index.ts';
import {
  formatReminderDays,
  isPetAnswer,
  isRentFrequency,
  isStoredStatus,
  parseReminderDays,
} from '../../domain/index.ts';
import type { Blocks } from '../../domain/index.ts';

import {
  activityInsert,
  allConditions,
  conditionalStatement,
  lastStatementChanged,
} from './sql-activity.ts';
import type { SqlCondition } from './sql-activity.ts';
import {
  numberColumn,
  optionalNumberColumn,
  optionalTextColumn,
  textColumn,
} from './sql-database.ts';
import type { SqlDatabase, SqlRow, SqlStatement, SqlValue } from './sql-database.ts';
import { noAttachedDocuments, releaseLetters } from './sql-document-repository.ts';
import { softDeleteStatements } from './sql-lifecycle-repository.ts';
import type { SqlResourceLifecycle } from './sql-lifecycle-repository.ts';
import { SQL_TRUE, SqlFragmentEnum } from './sql-text.ts';

const CONTRACT_COLUMNS = `
  SELECT c.id, c.account_id, c.property_id, c.room_id, c.status, c.start_date, c.end_date,
    c.current_end_date, c.early_end_date, c.reserved_end_date, c.other_adults, c.children,
    c.pets, c.rent_amount, c.rent_frequency, c.deposit_amount, c.renewal_months,
    c.notice_deadline, c.notice_reminder_days, c.non_renewal_notice_date,
    c.non_renewal_end_date, c.signed_at,
    c.cancelled_at, c.version, c.created_at, c.updated_at,
    p.name AS property_name, r.name AS room_name
  FROM contracts c
  JOIN properties p ON p.account_id = c.account_id AND p.id = c.property_id
  LEFT JOIN rentable_rooms r ON r.account_id = c.account_id AND r.id = c.room_id
`;

const CONTRACT_ORDER_SQL = 'ORDER BY c.start_date DESC, c.id';

const SELECT_SIGNERS_SQL = `
  SELECT s.contract_id, s.tenant_id, t.name
  FROM contract_tenants s
  JOIN tenants t ON t.account_id = s.account_id AND t.id = s.tenant_id
  JOIN contracts c ON c.account_id = s.account_id AND c.id = s.contract_id
  WHERE s.account_id = ? AND c.deleted_at IS NULL
`;

const SELECT_PERIODS_SQL = `
  SELECT d.contract_id, d.sequence, d.start_date, d.end_date, d.confirmed_at
  FROM contract_periods d
  JOIN contracts c ON c.account_id = d.account_id AND c.id = d.contract_id
  WHERE d.account_id = ? AND c.deleted_at IS NULL
`;

const PERIOD_ORDER_SQL = 'ORDER BY d.sequence';

const ONE_CONTRACT_SQL = 'AND c.id = ?';

const ONE_PROPERTY_SQL = 'AND c.property_id = ?';

const INSERT_CONTRACT_SQL = `
  INSERT INTO contracts
    (id, account_id, property_id, room_id, status, start_date, end_date, current_end_date,
     early_end_date, reserved_end_date, other_adults, children, pets, rent_amount,
     rent_frequency, deposit_amount, renewal_months, notice_deadline, notice_reminder_days,
     non_renewal_notice_date, non_renewal_end_date, signed_at, cancelled_at, version,
     created_at, updated_at)
  SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
  WHERE
`;

const UPDATE_CONTRACT_SQL = `
  UPDATE contracts
  SET property_id = ?, room_id = ?, status = ?, start_date = ?, end_date = ?,
    current_end_date = ?, early_end_date = ?, reserved_end_date = ?, other_adults = ?,
    children = ?, pets = ?, rent_amount = ?, rent_frequency = ?, deposit_amount = ?,
    renewal_months = ?, notice_deadline = ?, notice_reminder_days = ?, non_renewal_notice_date = ?,
    non_renewal_end_date = ?, signed_at = ?, cancelled_at = ?, version = ?, updated_at = ?
  WHERE account_id = ? AND id = ? AND
`;

// A contract that leaves the signed state keeps no rent schedule and no remembered requests.
const DELETE_SCHEDULE_SQL =
  'DELETE FROM rent_schedules WHERE account_id = ? AND contract_id = ? AND';

const DELETE_RENT_CHANGES_SQL =
  'DELETE FROM rent_changes WHERE account_id = ? AND contract_id = ? AND';

const DELETE_REQUEST_KEYS_SQL =
  'DELETE FROM rent_request_keys WHERE account_id = ? AND contract_id = ? AND';

const DELETE_SIGNERS_SQL = `
  DELETE FROM contract_tenants WHERE account_id = ? AND contract_id = ? AND
`;

const INSERT_SIGNER_SQL = `
  INSERT INTO contract_tenants (account_id, contract_id, tenant_id, created_at)
  SELECT ?, ?, ?, ?
  WHERE
`;

// A signer is shown with the property, so the property page lists everyone who signs for it.
const INSERT_LINK_SQL = `
  INSERT INTO property_tenants (account_id, property_id, tenant_id, created_at)
  SELECT ?, ?, ?, ?
  WHERE NOT EXISTS (
    SELECT 1 FROM property_tenants WHERE account_id = ? AND property_id = ? AND tenant_id = ?
  ) AND
`;

const INSERT_PERIOD_SQL = `
  INSERT INTO contract_periods (account_id, contract_id, sequence, start_date, end_date, confirmed_at)
  SELECT ?, ?, ?, ?, ?, ?
  WHERE
`;

const DELETE_PERIOD_SQL = `
  DELETE FROM contract_periods WHERE account_id = ? AND contract_id = ? AND sequence = ? AND
`;

const EXPECTED_VERSION_SQL = `
  EXISTS (
    SELECT 1 FROM contracts WHERE account_id = ? AND id = ? AND version = ? AND deleted_at IS NULL
  )
`;

const ACTIVE_PROPERTY_SQL = `
  EXISTS (
    SELECT 1 FROM properties
    WHERE account_id = ? AND id = ? AND deleted_at IS NULL AND archived_at IS NULL
  )
`;

const ACTIVE_ROOM_SQL = `
  EXISTS (
    SELECT 1 FROM rentable_rooms
    WHERE account_id = ? AND property_id = ? AND id = ? AND deleted_at IS NULL AND archived_at IS NULL
  )
`;

// Two contracts share a space when either covers the whole property or both name the same room.
const OVERLAP_MATCH_SQL = `
  o.account_id = ? AND o.property_id = ? AND o.id <> ? AND o.status = 'signed'
  AND o.deleted_at IS NULL
  AND (o.room_id IS NULL OR ? IS NULL OR o.room_id = ?)
  AND o.start_date <= ? AND o.reserved_end_date >= ?
`;

const NO_CONFLICT_SQL = `NOT EXISTS (SELECT 1 FROM contracts o WHERE ${OVERLAP_MATCH_SQL})`;

const SELECT_CONFLICTS_SQL = `
  SELECT o.id, o.room_id, o.start_date, o.reserved_end_date,
    (o.renewal_months IS NOT NULL AND o.early_end_date IS NULL
      AND o.non_renewal_notice_date IS NULL) AS pending_renewal
  FROM contracts o
  WHERE ${OVERLAP_MATCH_SQL}
  ORDER BY o.start_date, o.id
`;

const KEPT_SQL = 'c.deleted_at IS NULL';

// A signed contract still holds its space while it has not ended or its renewal is unresolved.
const COMMITMENT_SQL = `
  c.deleted_at IS NULL AND c.status = 'signed' AND (
    c.reserved_end_date >= ?
    OR (c.renewal_months IS NOT NULL AND c.early_end_date IS NULL
      AND c.non_renewal_notice_date IS NULL)
  )
`;

const PROPERTY_MATCH_SQL = 'c.account_id = ? AND c.property_id = ?';

const ROOM_MATCH_SQL = 'c.account_id = ? AND c.room_id = ?';

// Deleting a room or a signer waits until no contract row refers to it, including a deleted
// contract that can still be restored.
const ANY_STATE_SQL = '1 = 1';

// A contract for the whole property also commits each of its rooms.
const ROOM_COMMITMENT_MATCH_SQL = `
  c.account_id = ? AND (
    c.room_id = ?
    OR (c.room_id IS NULL AND c.property_id = (
      SELECT property_id FROM rentable_rooms WHERE account_id = ? AND id = ?
    ))
  )
`;

const SIGNER_MATCH_SQL = `
  c.account_id = ? AND EXISTS (
    SELECT 1 FROM contract_tenants s
    WHERE s.account_id = c.account_id AND s.contract_id = c.id AND s.tenant_id = ?
  )
`;

const PAYMENTS_SQL = `
  SELECT 1 FROM expected_rents WHERE account_id = ? AND contract_id = ?
  UNION ALL
  SELECT 1 FROM rent_receipts WHERE account_id = ? AND contract_id = ?
  UNION ALL
  SELECT 1 FROM deposit_movements WHERE account_id = ? AND contract_id = ?
`;

const NO_PAYMENTS_SQL = `NOT EXISTS (${PAYMENTS_SQL})`;

const RESTORE_CONTRACT_SQL =
  'UPDATE contracts SET deleted_at = NULL WHERE account_id = ? AND id = ? AND';

function placeholders(count: number): string {
  return Array.from({ length: count }, () => SqlFragmentEnum.PLACEHOLDER).join(
    SqlFragmentEnum.LIST_SEPARATOR,
  );
}

function overlapValues(record: ContractRecord): SqlValue[] {
  return [
    record.accountId,
    record.propertyId,
    record.id,
    record.roomId,
    record.roomId,
    record.reservedEndDate,
    record.startDate,
  ];
}

function activeParties(record: ContractRecord): SqlCondition {
  const tenantIds = record.signers.map((signer) => signer.tenantId);

  return allConditions([
    {
      sql: ACTIVE_PROPERTY_SQL,
      values: [record.accountId, record.propertyId],
    },
    ...(record.roomId === null
      ? []
      : [
          {
            sql: ACTIVE_ROOM_SQL,
            values: [record.accountId, record.propertyId, record.roomId],
          },
        ]),
    {
      sql: `(
        SELECT COUNT(*) FROM tenants
        WHERE account_id = ? AND id IN (${placeholders(tenantIds.length)})
          AND deleted_at IS NULL AND archived_at IS NULL
      ) = ?`,
      values: [record.accountId, ...tenantIds, tenantIds.length],
    },
  ]);
}

function contractValues(record: ContractRecord): SqlValue[] {
  return [
    record.propertyId,
    record.roomId,
    record.status,
    record.startDate,
    record.endDate,
    record.currentEndDate,
    record.earlyEndDate,
    record.reservedEndDate,
    record.otherAdults,
    record.children,
    record.pets,
    record.rentAmount,
    record.rentFrequency,
    record.depositAmount,
    record.renewalMonths,
    record.noticeDeadline,
    formatReminderDays(record.noticeReminderDays),
    record.nonRenewalNoticeDate,
    record.nonRenewalEndDate,
    record.signedAt,
    record.cancelledAt,
    record.version,
  ];
}

function signerStatements(record: ContractRecord, condition: SqlCondition): SqlStatement[] {
  return record.signers.flatMap((signer) => [
    conditionalStatement(
      INSERT_SIGNER_SQL,
      [record.accountId, record.id, signer.tenantId, record.updatedAt],
      condition,
    ),
    conditionalStatement(
      INSERT_LINK_SQL,
      [
        record.accountId,
        record.propertyId,
        signer.tenantId,
        record.updatedAt,
        record.accountId,
        record.propertyId,
        signer.tenantId,
      ],
      condition,
    ),
  ]);
}

function toRecord(row: SqlRow, signers: SignerRecord[], periods: ContractPeriod[]): ContractRecord {
  const status = textColumn(row, 'status');

  const pets = textColumn(row, 'pets');

  const frequency = optionalTextColumn(row, 'rent_frequency');

  return {
    accountId: textColumn(row, 'account_id'),
    cancelledAt: optionalTextColumn(row, 'cancelled_at'),
    children: optionalNumberColumn(row, 'children'),
    createdAt: textColumn(row, 'created_at'),
    currentEndDate: textColumn(row, 'current_end_date'),
    depositAmount: optionalNumberColumn(row, 'deposit_amount'),
    earlyEndDate: optionalTextColumn(row, 'early_end_date'),
    endDate: textColumn(row, 'end_date'),
    id: textColumn(row, 'id'),
    nonRenewalEndDate: optionalTextColumn(row, 'non_renewal_end_date'),
    nonRenewalNoticeDate: optionalTextColumn(row, 'non_renewal_notice_date'),
    noticeDeadline: optionalTextColumn(row, 'notice_deadline'),
    noticeReminderDays: parseReminderDays(textColumn(row, 'notice_reminder_days')),
    otherAdults: optionalNumberColumn(row, 'other_adults'),
    periods,
    pets: isPetAnswer(pets) ? pets : PetAnswerEnum.UNKNOWN,
    propertyId: textColumn(row, 'property_id'),
    propertyName: textColumn(row, 'property_name'),
    renewalMonths: optionalNumberColumn(row, 'renewal_months'),
    rentAmount: optionalNumberColumn(row, 'rent_amount'),
    rentFrequency: isRentFrequency(frequency) ? frequency : null,
    reservedEndDate: textColumn(row, 'reserved_end_date'),
    roomId: optionalTextColumn(row, 'room_id'),
    roomName: optionalTextColumn(row, 'room_name'),
    signedAt: optionalTextColumn(row, 'signed_at'),
    signers,
    startDate: textColumn(row, 'start_date'),
    status: isStoredStatus(status) ? status : ContractStatusEnum.DRAFT,
    updatedAt: textColumn(row, 'updated_at'),
    version: numberColumn(row, 'version'),
  };
}

function grouped<Entry>(rows: SqlRow[], map: (row: SqlRow) => Entry): Map<string, Entry[]> {
  const groups = new Map<string, Entry[]>();

  for (const row of rows) {
    const contractId = textColumn(row, 'contract_id');

    groups.set(contractId, [...(groups.get(contractId) ?? []), map(row)]);
  }

  return groups;
}

function toSigner(row: SqlRow): SignerRecord {
  return {
    name: textColumn(row, 'name'),
    tenantId: textColumn(row, 'tenant_id'),
  };
}

function toPeriod(row: SqlRow): ContractPeriod {
  return {
    confirmedAt: textColumn(row, 'confirmed_at'),
    endDate: textColumn(row, 'end_date'),
    sequence: numberColumn(row, 'sequence'),
    startDate: textColumn(row, 'start_date'),
  };
}

function toConflict(row: SqlRow): ContractConflict {
  return {
    contractId: textColumn(row, 'id'),
    endDate: textColumn(row, 'reserved_end_date'),
    pendingRenewal: numberColumn(row, 'pending_renewal') === SQL_TRUE,
    roomId: optionalTextColumn(row, 'room_id'),
    startDate: textColumn(row, 'start_date'),
  };
}

function purgeStatement(
  table: string,
  column: string,
): (accountId: string, id: string, condition: SqlCondition) => SqlStatement {
  return (accountId, id, condition) => ({
    sql: `DELETE FROM ${table} WHERE account_id = ? AND ${column} = ? AND ${condition.sql}`,
    values: [accountId, id, ...condition.values],
  });
}

// The rent tables hold nothing else by then: rent records stop a contract from leaving the signed state.
const PURGE_STATEMENTS = [
  purgeStatement('rent_request_keys', 'contract_id'),
  purgeStatement('rent_schedules', 'contract_id'),
  purgeStatement('rent_changes', 'contract_id'),
  purgeStatement('rent_period_suppressions', 'contract_id'),
  purgeStatement('rent_history', 'contract_id'),
  purgeStatement('rent_ledgers', 'contract_id'),
  purgeStatement('contract_tenants', 'contract_id'),
  purgeStatement('contract_periods', 'contract_id'),
  purgeStatement('contracts', 'id'),
];

// The letters whose non-renewal or rent changes a change of the contract takes back.
function withdrawnLetters(change: ContractChange): DocumentLetterType[] {
  return [
    ...(change.record.nonRenewalNoticeDate === null ? [DocumentLetterTypeEnum.NON_RENEWAL] : []),
    ...(change.requireNoPayments ? [DocumentLetterTypeEnum.RENT_CHANGE] : []),
  ];
}

export const CONTRACT_LIFECYCLES: SqlResourceLifecycle[] = [
  {
    purge: (item, condition) =>
      PURGE_STATEMENTS.map((statement) => statement(item.accountId, item.resourceId, condition)),
    resourceType: ActivityResourceEnum.CONTRACT,
    restore: (item, condition) => [
      conditionalStatement(RESTORE_CONTRACT_SQL, [item.accountId, item.resourceId], condition),
    ],
  },
];

export function createSqlContractRepository(database: SqlDatabase): ContractRepository {
  const changedLast = (statements: SqlStatement[]): Promise<boolean> =>
    lastStatementChanged(database, statements);

  async function exists(sql: string, values: SqlValue[]): Promise<boolean> {
    const rows = await database.query({
      sql: `SELECT EXISTS (SELECT 1 FROM contracts c WHERE ${sql}) AS found`,
      values,
    });

    return numberColumn(rows[0], 'found') === SQL_TRUE;
  }

  async function load(
    accountId: string,
    filterSql: string,
    filterValues: SqlValue[],
  ): Promise<ContractRecord[]> {
    const values = [accountId, ...filterValues];

    const [rows, signerRows, periodRows] = await Promise.all([
      database.query({
        sql: `${CONTRACT_COLUMNS} WHERE c.account_id = ? AND ${KEPT_SQL} ${filterSql} ${CONTRACT_ORDER_SQL}`,
        values,
      }),
      database.query({
        sql: `${SELECT_SIGNERS_SQL} ${filterSql} ${SqlFragmentEnum.TENANT_ORDER}`,
        values,
      }),
      database.query({
        sql: `${SELECT_PERIODS_SQL} ${filterSql} ${PERIOD_ORDER_SQL}`,
        values,
      }),
    ]);

    const signers = grouped(signerRows, toSigner);

    const periods = grouped(periodRows, toPeriod);

    return rows.map((row) => {
      const id = textColumn(row, 'id');

      return toRecord(row, signers.get(id) ?? [], periods.get(id) ?? []);
    });
  }

  async function blocks(
    commitmentMatchSql: string,
    commitmentValues: SqlValue[],
    historyMatchSql: string,
    historyValues: SqlValue[],
    historyStateSql: string,
    today: string,
  ): Promise<Blocks> {
    const [commitments, history] = await Promise.all([
      exists(`${commitmentMatchSql} AND ${COMMITMENT_SQL}`, [...commitmentValues, today]),
      exists(`${historyMatchSql} AND ${historyStateSql}`, historyValues),
    ]);

    return { commitments, documents: false, history };
  }

  return {
    async conflicts(record) {
      const rows = await database.query({
        sql: SELECT_CONFLICTS_SQL,
        values: overlapValues(record),
      });

      return rows.map(toConflict);
    },

    async find(accountId, id) {
      const [record] = await load(accountId, ONE_CONTRACT_SQL, [id]);

      return record ?? null;
    },

    async hasActiveParties(record) {
      const condition = activeParties(record);

      const rows = await database.query({
        sql: `SELECT (${condition.sql}) AS active`,
        values: condition.values,
      });

      return numberColumn(rows[0], 'active') === SQL_TRUE;
    },

    async hasPayments(accountId, id) {
      const rows = await database.query({
        sql: `SELECT EXISTS (${PAYMENTS_SQL}) AS found`,
        values: [accountId, id, accountId, id, accountId, id],
      });

      return numberColumn(rows[0], 'found') === SQL_TRUE;
    },

    async insert(record, activity) {
      const condition = activeParties(record);

      const changes = await database.batch([
        conditionalStatement(
          INSERT_CONTRACT_SQL,
          [
            record.id,
            record.accountId,
            ...contractValues(record),
            record.createdAt,
            record.updatedAt,
          ],
          condition,
        ),
        ...signerStatements(record, condition),
        activityInsert(activity, condition),
      ]);

      return changes[0] === 1;
    },

    list(accountId, propertyId) {
      return propertyId === null
        ? load(accountId, '', [])
        : load(accountId, ONE_PROPERTY_SQL, [propertyId]);
    },

    propertyBlocks(accountId, propertyId, today) {
      const values = [accountId, propertyId];

      return blocks(PROPERTY_MATCH_SQL, values, PROPERTY_MATCH_SQL, values, KEPT_SQL, today);
    },

    roomBlocks(accountId, roomId, today) {
      return blocks(
        ROOM_COMMITMENT_MATCH_SQL,
        [accountId, roomId, accountId, roomId],
        ROOM_MATCH_SQL,
        [accountId, roomId],
        ANY_STATE_SQL,
        today,
      );
    },

    save(change) {
      const { record } = change;

      const key = [record.accountId, record.id];

      // Every statement reads the state from before the last one, which alone changes the version.
      const condition = allConditions([
        {
          sql: EXPECTED_VERSION_SQL,
          values: [...key, change.expectedVersion],
        },
        ...(change.checkConflict ? [{ sql: NO_CONFLICT_SQL, values: overlapValues(record) }] : []),
        ...(change.requireActiveParties ? [activeParties(record)] : []),
        ...(change.requireNoPayments
          ? [{ sql: NO_PAYMENTS_SQL, values: [...key, ...key, ...key] }]
          : []),
      ]);

      return changedLast([
        activityInsert(change.activity, condition),
        ...(change.requireNoPayments
          ? [
              conditionalStatement(DELETE_SCHEDULE_SQL, key, condition),
              conditionalStatement(DELETE_REQUEST_KEYS_SQL, key, condition),
              conditionalStatement(DELETE_RENT_CHANGES_SQL, key, condition),
            ]
          : []),
        ...withdrawnLetters(change).map((letterType) =>
          releaseLetters(record.accountId, record.id, letterType, condition),
        ),
        ...(change.replaceSigners
          ? [
              conditionalStatement(DELETE_SIGNERS_SQL, key, condition),
              ...signerStatements(record, condition),
            ]
          : []),
        ...(change.removePeriod === null
          ? []
          : [conditionalStatement(DELETE_PERIOD_SQL, [...key, change.removePeriod], condition)]),
        ...(change.addPeriod === null
          ? []
          : [
              conditionalStatement(
                INSERT_PERIOD_SQL,
                [
                  ...key,
                  change.addPeriod.sequence,
                  change.addPeriod.startDate,
                  change.addPeriod.endDate,
                  change.addPeriod.confirmedAt,
                ],
                condition,
              ),
            ]),
        conditionalStatement(
          UPDATE_CONTRACT_SQL,
          [...contractValues(record), record.updatedAt, ...key],
          condition,
        ),
      ]);
    },

    signs(accountId, propertyId, tenantId) {
      return exists(`${PROPERTY_MATCH_SQL} AND ${KEPT_SQL} AND ${SIGNER_MATCH_SQL}`, [
        accountId,
        propertyId,
        accountId,
        tenantId,
      ]);
    },

    softDelete(deletion, expectedVersion) {
      const { activity, item } = deletion;

      const attached = noAttachedDocuments(
        item.accountId,
        ActivityResourceEnum.CONTRACT,
        item.resourceId,
      );

      const condition: SqlCondition = {
        sql: `EXISTS (
          SELECT 1 FROM contracts
          WHERE account_id = ? AND id = ? AND version = ? AND deleted_at IS NULL
            AND status <> 'signed'
        ) AND ${attached.sql}`,
        values: [item.accountId, item.resourceId, expectedVersion, ...attached.values],
      };

      return changedLast([
        ...softDeleteStatements(item, activity, condition),
        conditionalStatement(
          'UPDATE contracts SET deleted_at = ? WHERE account_id = ? AND id = ? AND',
          [item.deletedAt, item.accountId, item.resourceId],
          condition,
        ),
      ]);
    },

    async tenantBlocks(accountId, tenantId) {
      return {
        commitments: false,
        documents: false,
        history: await exists(`${SIGNER_MATCH_SQL} AND ${ANY_STATE_SQL}`, [accountId, tenantId]),
      };
    },
  };
}
