import { EXPENSE_CATEGORIES, EXPENSE_CURRENCY } from '@rent-hub/contracts';
import type {
  Expense,
  ExpenseCategory,
  ExpenseFields,
  ExpenseRequest,
  ExpenseTotals,
} from '@rent-hub/contracts';

import { apiRequest, dataOf, isObject, parseNothing } from './api';
import type { ApiResult } from './api';

const GET_METHOD = 'GET';

const POST_METHOD = 'POST';

const PATCH_METHOD = 'PATCH';

const DELETE_METHOD = 'DELETE';

const FROM_PARAMETER = 'from';

const TO_PARAMETER = 'to';

const CATEGORY_PARAMETER = 'category';

const PROPERTY_PARAMETER = 'propertyId';

export const AMOUNT_FIELD = 'amount';

export const EXPENSE_DATE_FIELD = 'expenseDate';

// Which expenses a list shows; a null leaves that choice open.
export interface ExpenseFilters {
  category: ExpenseCategory | null;
  from: string | null;
  propertyId: string | null;
  to: string | null;
}

export const NO_FILTERS: ExpenseFilters = {
  category: null,
  from: null,
  propertyId: null,
  to: null,
};

export interface ExpenseList {
  expenses: Expense[];
  // Of every expense that matches the filters.
  totals: ExpenseTotals;
}

export function categoryOf(value: unknown): ExpenseCategory | null {
  return EXPENSE_CATEGORIES.find((category) => category === value) ?? null;
}

export function expenseOf(value: unknown): Expense | null {
  if (!isObject(value)) return null;

  const category = categoryOf(value.category);

  const { amount, createdAt, currency, description, expenseDate } = value;

  const { id, propertyId, updatedAt } = value;

  if (
    !category ||
    typeof amount !== 'number' ||
    typeof createdAt !== 'string' ||
    currency !== EXPENSE_CURRENCY ||
    (description !== null && typeof description !== 'string') ||
    typeof expenseDate !== 'string' ||
    typeof id !== 'string' ||
    typeof propertyId !== 'string' ||
    typeof updatedAt !== 'string'
  ) {
    return null;
  }

  return {
    amount,
    category,
    createdAt,
    currency: EXPENSE_CURRENCY,
    description,
    expenseDate,
    id,
    propertyId,
    updatedAt,
  };
}

function totalsOf(value: unknown): ExpenseTotals | null {
  if (!isObject(value) || !isObject(value.byCategory)) return null;

  const { amount, byCategory, count } = value;

  const { condominium, insurance, maintenance, other, taxes, utilities } =
    byCategory;

  if (
    typeof amount !== 'number' ||
    typeof count !== 'number' ||
    typeof condominium !== 'number' ||
    typeof insurance !== 'number' ||
    typeof maintenance !== 'number' ||
    typeof other !== 'number' ||
    typeof taxes !== 'number' ||
    typeof utilities !== 'number'
  ) {
    return null;
  }

  return {
    amount,
    byCategory: {
      condominium,
      insurance,
      maintenance,
      other,
      taxes,
      utilities,
    },
    count,
  };
}

function parseExpense(value: unknown): Expense | null {
  return expenseOf(dataOf(value));
}

function parseList(value: unknown): ExpenseList | null {
  const data = dataOf(value);

  const totals = isObject(value) ? totalsOf(value.totals) : null;

  if (!Array.isArray(data) || !totals) return null;

  const expenses: Expense[] = [];

  for (const entry of data) {
    const expense = expenseOf(entry);

    if (!expense) return null;

    expenses.push(expense);
  }

  return { expenses, totals };
}

function expensesPath(accountId: string): string {
  return `/accounts/${accountId}/expenses`;
}

function expensePath(accountId: string, expenseId: string): string {
  return `${expensesPath(accountId)}/${expenseId}`;
}

function queryOf(filters: ExpenseFilters): string {
  const query = new URLSearchParams();

  if (filters.from) query.set(FROM_PARAMETER, filters.from);

  if (filters.to) query.set(TO_PARAMETER, filters.to);

  if (filters.category) query.set(CATEGORY_PARAMETER, filters.category);

  if (filters.propertyId) query.set(PROPERTY_PARAMETER, filters.propertyId);

  const text = query.toString();

  return text === '' ? '' : `?${text}`;
}

// Lists expenses with the newest expense date first, and their totals.
export function listExpenses(
  accountId: string,
  filters: ExpenseFilters = NO_FILTERS,
): Promise<ApiResult<ExpenseList>> {
  return apiRequest(
    GET_METHOD,
    `${expensesPath(accountId)}${queryOf(filters)}`,
    parseList,
  );
}

export function getExpense(
  accountId: string,
  expenseId: string,
): Promise<ApiResult<Expense>> {
  return apiRequest(
    GET_METHOD,
    expensePath(accountId, expenseId),
    parseExpense,
  );
}

// The request key makes a repeated request record the expense once.
export function createExpense(
  accountId: string,
  propertyId: string,
  fields: ExpenseFields,
  requestKey: string,
): Promise<ApiResult<Expense>> {
  return apiRequest(
    POST_METHOD,
    `/accounts/${accountId}/properties/${propertyId}/expenses`,
    parseExpense,
    fields,
    requestKey,
  );
}

export function updateExpense(
  accountId: string,
  expenseId: string,
  changes: ExpenseRequest,
): Promise<ApiResult<Expense>> {
  return apiRequest(
    PATCH_METHOD,
    expensePath(accountId, expenseId),
    parseExpense,
    changes,
  );
}

export function deleteExpense(
  accountId: string,
  expenseId: string,
): Promise<ApiResult<true>> {
  return apiRequest(
    DELETE_METHOD,
    expensePath(accountId, expenseId),
    parseNothing,
  );
}
