import type { DepositMovementKind } from '@rent-hub/contracts';

const NO_MONEY = 0;

export interface DepositAmount {
  amount: number;
  kind: DepositMovementKind;
}

export interface DepositTotals {
  balance: number;
  deductedAmount: number;
  receivedAmount: number;
  returnedAmount: number;
}

function total(movements: DepositAmount[], kind: DepositMovementKind): number {
  return movements
    .filter((movement) => movement.kind === kind)
    .reduce((sum, movement) => sum + movement.amount, NO_MONEY);
}

// The tracked balance is what was recorded as received less what was returned and deducted.
export function depositTotals(movements: DepositAmount[]): DepositTotals {
  const receivedAmount = total(movements, 'received');

  const returnedAmount = total(movements, 'returned');

  const deductedAmount = total(movements, 'deducted');

  return {
    balance: receivedAmount - returnedAmount - deductedAmount,
    deductedAmount,
    receivedAmount,
    returnedAmount,
  };
}

/**
 * Whether the landlord must confirm a change before it is saved: it leaves the
 * balance below zero and lower than it was. A change that raises a negative
 * balance needs no confirmation.
 */
export function needsBalanceConfirmation(
  before: number,
  after: number,
): boolean {
  return after < NO_MONEY && after < before;
}
