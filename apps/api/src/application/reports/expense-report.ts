import { CURRENCY, EXPENSE_CATEGORIES } from '@rent-hub/contracts';
import type { ExpenseReport } from '@rent-hub/contracts';

import { monthOf, monthsOf } from '../../domain/index.ts';
import type { ExpenseRecord } from '../expenses/index.ts';

function totalOf(expenses: readonly ExpenseRecord[]): number {
  return expenses.reduce((sum, expense) => sum + expense.amount, 0);
}

/**
 * Expenses by the date the landlord gave them, month by month and by
 * category. Each expense counts once, also when it is the actual cost of a
 * piece of maintenance; maintenance estimates are not expenses.
 */
export function expenseReport(
  year: number,
  expenses: readonly ExpenseRecord[],
): ExpenseReport {
  return {
    categories: EXPENSE_CATEGORIES.map((category) => ({
      category,
      total: totalOf(
        expenses.filter((expense) => expense.category === category),
      ),
    })),
    currency: CURRENCY,
    months: monthsOf(year).map((month) => ({
      month,
      total: totalOf(
        expenses.filter((expense) => monthOf(expense.expenseDate) === month),
      ),
    })),
    total: totalOf(expenses),
    year,
  };
}
