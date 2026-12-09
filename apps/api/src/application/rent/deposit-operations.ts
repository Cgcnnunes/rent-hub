import type {
  DepositLedger,
  DepositMovement,
  DepositMovementFields,
  RentLedger,
} from '@rent-hub/contracts';
import {
  ActivityActionEnum,
  ActivityResourceEnum,
  DepositMovementKindEnum,
} from '@rent-hub/contracts';

import type { Operation } from '../../domain/access.ts';
import {
  depositTotals,
  needsBalanceConfirmation,
} from '../../domain/deposits.ts';
import type { AuthenticatedUser } from '../auth/auth-service.ts';
import type { ContractRecord } from '../contracts/ports.ts';

import { RentError } from './rent-kit.ts';
import type { Context, LedgerKit } from './rent-kit.ts';

const WRITE: Operation = 'write';

export type DepositChanges = Partial<Omit<DepositMovementFields, 'kind'>>;

export interface DepositOperations {
  /**
   * Records deposit money received, returned, or deducted. A change that would
   * leave the tracked balance negative is refused until the landlord confirms
   * that exact balance.
   */
  addDeposit(
    user: AuthenticatedUser,
    accountId: string,
    contractId: string,
    fields: DepositMovementFields,
    confirmedBalance: number | null,
    requestKey: string | null,
  ): Promise<RentLedger>;

  removeDeposit(
    user: AuthenticatedUser,
    accountId: string,
    movementId: string,
    confirmedBalance: number | null,
  ): Promise<void>;

  updateDeposit(
    user: AuthenticatedUser,
    accountId: string,
    movementId: string,
    changes: DepositChanges,
    confirmedBalance: number | null,
  ): Promise<RentLedger>;
}

export function toDepositLedger(
  contract: ContractRecord,
  movements: DepositMovement[],
): DepositLedger {
  return {
    ...depositTotals(movements),
    agreedAmount: contract.depositAmount,
    movements,
  };
}

// The confirmation must name the balance the change really leaves, so a balance that moved meanwhile asks again.
function requireBalance(
  before: DepositMovement[],
  after: DepositMovement[],
  confirmedBalance: number | null,
): void {
  const currentBalance = depositTotals(before).balance;

  const resultingBalance = depositTotals(after).balance;

  if (
    needsBalanceConfirmation(currentBalance, resultingBalance) &&
    confirmedBalance !== resultingBalance
  ) {
    throw new RentError('negative_balance', null, {
      currentBalance,
      resultingBalance,
    });
  }
}

function movementIn(context: Context, id: string): DepositMovement {
  const found = context.ledger.deposits.find(
    (candidate) => candidate.id === id,
  );

  if (!found) throw new RentError('not_found');

  return found;
}

function requireExplanation(movement: DepositMovementFields): void {
  if (
    movement.kind === DepositMovementKindEnum.DEDUCTED &&
    movement.explanation === null
  ) {
    throw new RentError('invalid_field', 'explanation');
  }
}

export function createDepositOperations(kit: LedgerKit): DepositOperations {
  return {
    async addDeposit(
      user,
      accountId,
      contractId,
      fields,
      confirmedBalance,
      requestKey,
    ) {
      const context = await kit.open(user, accountId, contractId, WRITE);

      requireExplanation(fields);

      const request = await kit.keyed(context, requestKey, [
        'deposit',
        fields.kind,
        fields.amount,
        fields.date,
        fields.explanation,
        confirmedBalance,
      ]);

      if (request === 'replayed') return kit.toLedger(context);

      const now = kit.now();

      const record: DepositMovement = {
        ...fields,
        createdAt: now,
        id: kit.newId(),
        updatedAt: now,
      };

      const { deposits } = context.ledger;

      requireBalance(deposits, [...deposits, record], confirmedBalance);

      return kit.commit(user, context, now, {
        action: ActivityActionEnum.CREATED,
        history: [
          kit.entry(user, now, {
            action: 'added',
            amountAfter: record.amount,
            dateAfter: record.date,
            subjectId: record.id,
            subjectType: 'deposit_movement',
          }),
        ],
        operations: [
          { kind: 'insert_deposit', record },
          ...kit.keyOperations(request, now),
        ],
        resourceId: record.id,
        resourceType: ActivityResourceEnum.DEPOSIT_MOVEMENT,
      });
    },

    async removeDeposit(user, accountId, movementId, confirmedBalance) {
      const context = await kit.openBy(user, accountId, 'deposit', movementId);

      const target = movementIn(context, movementId);

      const { deposits } = context.ledger;

      requireBalance(
        deposits,
        deposits.filter((movement) => movement.id !== movementId),
        confirmedBalance,
      );

      const removal = kit.deletion(
        user,
        context,
        ActivityResourceEnum.DEPOSIT_MOVEMENT,
        movementId,
        target.date,
      );

      await kit.commit(user, context, removal.item.deletedAt, {
        action: removal.activity.action,
        deletion: removal,
        history: [],
        operations: [
          {
            deletedAt: removal.item.deletedAt,
            id: movementId,
            kind: 'delete_deposit',
          },
        ],
        resourceId: movementId,
        resourceType: ActivityResourceEnum.DEPOSIT_MOVEMENT,
      });
    },

    async updateDeposit(
      user,
      accountId,
      movementId,
      changes,
      confirmedBalance,
    ) {
      const context = await kit.openBy(user, accountId, 'deposit', movementId);

      const current = movementIn(context, movementId);

      const now = kit.now();

      const record: DepositMovement = {
        ...current,
        amount: changes.amount ?? current.amount,
        date: changes.date ?? current.date,
        explanation:
          changes.explanation === undefined
            ? current.explanation
            : changes.explanation,
        updatedAt: now,
      };

      requireExplanation(record);

      const { deposits } = context.ledger;

      requireBalance(
        deposits,
        deposits.map((movement) =>
          movement.id === movementId ? record : movement,
        ),
        confirmedBalance,
      );

      const isCorrected =
        record.amount !== current.amount || record.date !== current.date;

      return kit.commit(user, context, now, {
        action: ActivityActionEnum.UPDATED,
        history: isCorrected
          ? [
              kit.entry(user, now, {
                action: 'changed',
                amountAfter: record.amount,
                amountBefore: current.amount,
                dateAfter: record.date,
                dateBefore: current.date,
                subjectId: record.id,
                subjectType: 'deposit_movement',
              }),
            ]
          : [],
        operations: [{ kind: 'update_deposit', record }],
        resourceId: record.id,
        resourceType: ActivityResourceEnum.DEPOSIT_MOVEMENT,
      });
    },
  };
}
