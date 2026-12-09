import {
  EXPENSE_AMOUNT_MAXIMUM,
  EXPENSE_CATEGORIES,
  EXPENSE_CURRENCY,
} from '@rent-hub/contracts';
import type { ExpenseCategory, ExpenseTotals } from '@rent-hub/contracts';

export interface ExpenseAmount {
  amount: number;
  category: ExpenseCategory;
}

export function isExpenseCategory(value: unknown): value is ExpenseCategory {
  return EXPENSE_CATEGORIES.some((category) => category === value);
}

/** An amount is a positive number of whole cents. */
export function isExpenseAmount(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value > 0 &&
    value <= EXPENSE_AMOUNT_MAXIMUM
  );
}

export function isExpenseCurrency(
  value: unknown,
): value is typeof EXPENSE_CURRENCY {
  return value === EXPENSE_CURRENCY;
}

/** Adds the expenses up, in total and for each category, including those with none. */
export function expenseTotals(expenses: ExpenseAmount[]): ExpenseTotals {
  const byCategory: Record<ExpenseCategory, number> = {
    condominium: 0,
    insurance: 0,
    maintenance: 0,
    other: 0,
    taxes: 0,
    utilities: 0,
  };

  let amount = 0;

  for (const expense of expenses) {
    byCategory[expense.category] += expense.amount;

    amount += expense.amount;
  }

  return { amount, byCategory, count: expenses.length };
}
