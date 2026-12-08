import { describe, expect, it } from 'vitest';

import { depositTotals, needsBalanceConfirmation } from './deposits.ts';

describe('deposit totals', () => {
  it('are zero without movements', () => {
    expect(depositTotals([])).toEqual({
      balance: 0,
      deductedAmount: 0,
      receivedAmount: 0,
      returnedAmount: 0,
    });
  });

  it('subtract returns and deductions from what was received', () => {
    expect(
      depositTotals([
        { amount: 100_000, kind: 'received' },
        { amount: 20_000, kind: 'received' },
        { amount: 30_000, kind: 'returned' },
        { amount: 15_000, kind: 'deducted' },
      ]),
    ).toEqual({
      balance: 75_000,
      deductedAmount: 15_000,
      receivedAmount: 120_000,
      returnedAmount: 30_000,
    });
  });

  it('show a negative balance instead of hiding it', () => {
    expect(depositTotals([{ amount: 500, kind: 'returned' }]).balance).toBe(
      -500,
    );
  });
});

describe('balance confirmation', () => {
  it('is needed when a change leaves the balance below zero and lower than before', () => {
    expect(needsBalanceConfirmation(1000, -1)).toBe(true);
    expect(needsBalanceConfirmation(-1, -2)).toBe(true);
  });

  it('is not needed at zero, above zero, or when a negative balance rises or stays', () => {
    expect(needsBalanceConfirmation(1000, 0)).toBe(false);
    expect(needsBalanceConfirmation(1000, 1)).toBe(false);
    expect(needsBalanceConfirmation(-500, -100)).toBe(false);
    expect(needsBalanceConfirmation(-500, -500)).toBe(false);
  });
});
