import { EXPENSE_AMOUNT_MAXIMUM } from '@rent-hub/contracts';
import { describe, expect, it } from 'vitest';

import {
  expenseTotals,
  isExpenseAmount,
  isExpenseCategory,
  isExpenseCurrency,
} from './expenses.ts';

describe('expense rules', () => {
  it('accepts only the built-in categories', () => {
    expect(isExpenseCategory('condominium')).toBe(true);
    expect(isExpenseCategory('taxes')).toBe(true);
    expect(isExpenseCategory('Taxes')).toBe(false);
    expect(isExpenseCategory('cleaning')).toBe(false);
    expect(isExpenseCategory(null)).toBe(false);
  });

  it('accepts whole cents from one up to the maximum', () => {
    expect(isExpenseAmount(1)).toBe(true);
    expect(isExpenseAmount(EXPENSE_AMOUNT_MAXIMUM)).toBe(true);
    expect(isExpenseAmount(0)).toBe(false);
    expect(isExpenseAmount(-500)).toBe(false);
    expect(isExpenseAmount(10.5)).toBe(false);
    expect(isExpenseAmount(EXPENSE_AMOUNT_MAXIMUM + 1)).toBe(false);
    expect(isExpenseAmount('100')).toBe(false);
  });

  it('accepts only euros', () => {
    expect(isExpenseCurrency('EUR')).toBe(true);
    expect(isExpenseCurrency('eur')).toBe(false);
    expect(isExpenseCurrency('USD')).toBe(false);
  });

  it('adds expenses up in total and by category', () => {
    expect(
      expenseTotals([
        { amount: 12_000, category: 'condominium' },
        { amount: 4_550, category: 'utilities' },
        { amount: 3_000, category: 'condominium' },
      ]),
    ).toEqual({
      amount: 19_550,
      byCategory: {
        condominium: 15_000,
        insurance: 0,
        maintenance: 0,
        other: 0,
        taxes: 0,
        utilities: 4_550,
      },
      count: 3,
    });
  });

  it('reports zero for every category when there are no expenses', () => {
    const totals = expenseTotals([]);

    expect(totals.amount).toBe(0);
    expect(totals.count).toBe(0);
    expect(Object.values(totals.byCategory)).toEqual([0, 0, 0, 0, 0, 0]);
  });
});
