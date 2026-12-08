import { describe, expect, it } from 'vitest';

import {
  isOverdue,
  remaining,
  rentStatus,
  suggestAllocations,
  summarize,
} from './rent.ts';
import type { RentBalance } from './rent.ts';

function balance(
  id: string,
  dueDate: string,
  amount: number,
  allocatedAmount = 0,
  reducedAmount = 0,
): RentBalance {
  return { allocatedAmount, amount, dueDate, id, reducedAmount };
}

describe('rent balances', () => {
  it('subtracts allocations and reductions from the expected amount', () => {
    expect(remaining(balance('a', '2026-03-01', 500, 200, 50))).toBe(250);
  });

  it('is not overdue on the due date and is overdue the day after', () => {
    const march = balance('a', '2026-03-01', 500);

    expect(isOverdue(march, '2026-03-01')).toBe(false);
    expect(isOverdue(march, '2026-03-02')).toBe(true);
  });

  it('is never overdue once nothing remains', () => {
    expect(
      isOverdue(balance('a', '2026-03-01', 500, 450, 50), '2027-01-01'),
    ).toBe(false);
  });

  it('derives the status from the balance and the day', () => {
    expect(rentStatus(balance('a', '2026-03-08', 500), '2026-03-01')).toBe(
      'open',
    );
    expect(rentStatus(balance('a', '2026-03-08', 500, 100), '2026-03-08')).toBe(
      'partial',
    );
    expect(
      rentStatus(balance('a', '2026-03-08', 500, 0, 100), '2026-03-01'),
    ).toBe('partial');
    expect(rentStatus(balance('a', '2026-03-08', 500, 100), '2026-03-09')).toBe(
      'overdue',
    );
    expect(
      rentStatus(balance('a', '2026-03-08', 500, 400, 100), '2026-03-09'),
    ).toBe('settled');
  });
});

describe('allocation suggestions', () => {
  const balances = [
    balance('march', '2026-03-01', 500),
    balance('january', '2026-01-01', 500, 500),
    balance('february', '2026-02-01', 500, 300, 50),
  ];

  it('fills the oldest outstanding rent first', () => {
    expect(suggestAllocations(balances, 400)).toEqual([
      { amount: 150, expectedRentId: 'february' },
      { amount: 250, expectedRentId: 'march' },
    ]);
  });

  it('leaves what exceeds every balance unallocated', () => {
    expect(suggestAllocations(balances, 5000)).toEqual([
      { amount: 150, expectedRentId: 'february' },
      { amount: 500, expectedRentId: 'march' },
    ]);
  });

  it('suggests nothing when nothing is owed', () => {
    expect(
      suggestAllocations([balance('a', '2026-01-01', 500, 500)], 100),
    ).toEqual([]);
  });
});

describe('rent summary', () => {
  it('keeps unallocated credit apart from the balances', () => {
    const summary = summarize(
      [
        balance('january', '2026-01-01', 500, 500),
        balance('february', '2026-02-01', 500, 100, 50),
        balance('april', '2026-04-01', 500),
      ],
      [600, 200],
      '2026-03-01',
    );

    expect(summary).toEqual({
      allocatedAmount: 600,
      creditAmount: 200,
      expectedAmount: 1500,
      outstandingAmount: 850,
      overdueAmount: 350,
      receivedAmount: 800,
      reducedAmount: 50,
    });
  });
});
