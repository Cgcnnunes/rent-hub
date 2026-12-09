import type {
  RentChange,
  RentChangeFields,
  RentChangePreview,
  RentLedger,
} from '@rent-hub/contracts';
import {
  ActivityActionEnum,
  ActivityResourceEnum,
  RentChangeStatusEnum,
} from '@rent-hub/contracts';

import type { Operation } from '../../domain/access.ts';
import { amountOn, planRentChange } from '../../domain/rent-changes.ts';
import type {
  AmountChange,
  ChangeCandidate,
  RentChangePlan,
} from '../../domain/rent-changes.ts';
import type { AuthenticatedUser } from '../auth/auth-service.ts';

import type { LedgerRecord } from './ports.ts';
import { RentError } from './rent-kit.ts';
import type { Context, LedgerKit } from './rent-kit.ts';

const WRITE: Operation = 'write';

export interface RentChangeOperations {
  /**
   * Applies a proposed change to the entries the landlord saw in the preview.
   * When the entries it would rewrite are no longer those, nothing is changed.
   */
  applyRentChange(
    user: AuthenticatedUser,
    accountId: string,
    rentChangeId: string,
    expectedRentIds: string[],
  ): Promise<RentLedger>;

  cancelRentChange(
    user: AuthenticatedUser,
    accountId: string,
    rentChangeId: string,
  ): Promise<RentLedger>;

  previewRentChange(
    user: AuthenticatedUser,
    accountId: string,
    rentChangeId: string,
  ): Promise<RentChangePreview>;

  proposeRentChange(
    user: AuthenticatedUser,
    accountId: string,
    contractId: string,
    fields: RentChangeFields,
  ): Promise<RentLedger>;

  updateRentChange(
    user: AuthenticatedUser,
    accountId: string,
    rentChangeId: string,
    changes: Partial<RentChangeFields>,
  ): Promise<RentLedger>;
}

// The applied changes of a contract, as the amounts that hold from each effective date.
export function appliedAmounts(
  ledger: LedgerRecord,
  exceptId: string | null = null,
): AmountChange[] {
  return ledger.rentChanges
    .filter(
      (change) =>
        change.status === RentChangeStatusEnum.APPLIED &&
        change.id !== exceptId,
    )
    .map((change) => ({
      amount: change.newAmount,
      effectiveDate: change.effectiveDate,
    }));
}

function changeIn(context: Context, id: string): RentChange {
  const found = context.ledger.rentChanges.find(
    (candidate) => candidate.id === id,
  );

  if (!found) throw new RentError('not_found');

  return found;
}

function requireProposed(change: RentChange): void {
  if (change.status !== RentChangeStatusEnum.PROPOSED)
    throw new RentError('rent_change_state');
}

// A contract has one change per effective date; a cancelled one does not count.
function requireDate(context: Context, change: RentChange): void {
  if (change.effectiveDate < context.contract.startDate) {
    throw new RentError('invalid_field', 'effectiveDate');
  }

  const isTaken = context.ledger.rentChanges.some(
    (other) =>
      other.id !== change.id &&
      other.status !== RentChangeStatusEnum.CANCELLED &&
      other.effectiveDate === change.effectiveDate,
  );

  if (isTaken) throw new RentError('rent_change_date_taken');
}

// The ongoing rent just before the change: the schedule's or the contract's amount, as changed so far.
function previousAmount(context: Context, change: RentChange): number | null {
  const { contract, ledger } = context;

  return amountOn(
    ledger.schedule?.amount ?? contract.rentAmount,
    appliedAmounts(ledger, change.id),
    change.effectiveDate,
  );
}

function planFor(context: Context, change: RentChange): RentChangePlan {
  const { ledger } = context;

  const candidates: ChangeCandidate[] = ledger.expected.map((entry) => ({
    amount: entry.amount,
    endDate: entry.endDate,
    hasActivity:
      ledger.allocations.some(
        (allocation) => allocation.expectedRentId === entry.id,
      ) ||
      ledger.reductions.some(
        (reduction) => reduction.expectedRentId === entry.id,
      ),
    id: entry.id,
    startDate: entry.startDate,
  }));

  return planRentChange(
    candidates,
    change.effectiveDate,
    change.newAmount,
    previousAmount(context, change),
  );
}

function isSameSet(first: string[], second: string[]): boolean {
  const expected = new Set(first);

  return (
    expected.size === second.length &&
    new Set(second).size === second.length &&
    second.every((id) => expected.has(id))
  );
}

export function createRentChangeOperations(
  kit: LedgerKit,
): RentChangeOperations {
  function save(
    user: AuthenticatedUser,
    context: Context,
    now: string,
    record: RentChange,
    action: string,
  ): Promise<RentLedger> {
    return kit.commit(user, context, now, {
      action,
      history: [],
      operations: [{ kind: 'update_rent_change', record }],
      resourceId: record.id,
      resourceType: ActivityResourceEnum.RENT_CHANGE,
    });
  }

  return {
    async applyRentChange(user, accountId, rentChangeId, expectedRentIds) {
      const context = await kit.openBy(
        user,
        accountId,
        'rent_change',
        rentChangeId,
      );

      const change = changeIn(context, rentChangeId);

      requireProposed(change);

      const plan = planFor(context, change);

      const ids = plan.updates.map((entry) => entry.id);

      if (!isSameSet(ids, expectedRentIds)) {
        throw new RentError('preview_outdated');
      }

      const now = kit.now();

      const record: RentChange = {
        ...change,
        appliedAt: now,
        previousAmount: previousAmount(context, change),
        status: RentChangeStatusEnum.APPLIED,
        updatedAt: now,
      };

      return kit.commit(user, context, now, {
        action: ActivityActionEnum.RENT_CHANGE_APPLIED,
        history: plan.updates.map((entry) =>
          kit.entry(user, now, {
            action: 'changed',
            amountAfter: change.newAmount,
            amountBefore: entry.amount,
            relatedId: change.id,
            subjectId: entry.id,
            subjectType: 'expected_rent',
          }),
        ),
        operations: [
          ...(ids.length > 0
            ? [
                {
                  amount: change.newAmount,
                  ids,
                  kind: 'update_expected_amounts' as const,
                  updatedAt: now,
                },
              ]
            : []),
          { kind: 'update_rent_change', record },
        ],
        resourceId: record.id,
        resourceType: ActivityResourceEnum.RENT_CHANGE,
      });
    },

    async cancelRentChange(user, accountId, rentChangeId) {
      const context = await kit.openBy(
        user,
        accountId,
        'rent_change',
        rentChangeId,
      );

      const change = changeIn(context, rentChangeId);

      requireProposed(change);

      const now = kit.now();

      return save(
        user,
        context,
        now,
        {
          ...change,
          cancelledAt: now,
          status: RentChangeStatusEnum.CANCELLED,
          updatedAt: now,
        },
        ActivityActionEnum.CANCELLED,
      );
    },

    async previewRentChange(user, accountId, rentChangeId) {
      const context = await kit.openBy(
        user,
        accountId,
        'rent_change',
        rentChangeId,
      );

      const change = changeIn(context, rentChangeId);

      requireProposed(change);

      const plan = planFor(context, change);

      return {
        previousAmount: previousAmount(context, change),
        skipped: plan.skipped.map((entry) => ({
          amount: entry.amount,
          expectedRentId: entry.id,
          periodEnd: entry.endDate,
          periodStart: entry.startDate,
          reason: entry.reason,
        })),
        updates: plan.updates.map((entry) => ({
          amount: entry.amount,
          expectedRentId: entry.id,
          newAmount: change.newAmount,
          periodEnd: entry.endDate,
          periodStart: entry.startDate,
        })),
      };
    },

    async proposeRentChange(user, accountId, contractId, fields) {
      const context = await kit.open(user, accountId, contractId, WRITE);

      const now = kit.now();

      const record: RentChange = {
        ...fields,
        appliedAt: null,
        cancelledAt: null,
        createdAt: now,
        id: kit.newId(),
        previousAmount: null,
        status: RentChangeStatusEnum.PROPOSED,
        updatedAt: now,
      };

      requireDate(context, record);

      return kit.commit(user, context, now, {
        action: ActivityActionEnum.CREATED,
        history: [],
        operations: [{ kind: 'insert_rent_change', record }],
        resourceId: record.id,
        resourceType: ActivityResourceEnum.RENT_CHANGE,
      });
    },

    async updateRentChange(user, accountId, rentChangeId, changes) {
      const context = await kit.openBy(
        user,
        accountId,
        'rent_change',
        rentChangeId,
      );

      const current = changeIn(context, rentChangeId);

      requireProposed(current);

      const now = kit.now();

      const record: RentChange = {
        ...current,
        effectiveDate: changes.effectiveDate ?? current.effectiveDate,
        newAmount: changes.newAmount ?? current.newAmount,
        note: changes.note === undefined ? current.note : changes.note,
        noticeSentDate:
          changes.noticeSentDate === undefined
            ? current.noticeSentDate
            : changes.noticeSentDate,
        updatedAt: now,
      };

      requireDate(context, record);

      return save(user, context, now, record, ActivityActionEnum.UPDATED);
    },
  };
}
