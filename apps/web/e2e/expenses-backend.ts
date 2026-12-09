import type { Page } from '@playwright/test';

import {
  data,
  idSequence,
  listPage,
  notFound,
  queuedFailure,
  readRequest,
  recordItem,
  recordOf,
  textOrNull,
} from './mock-route';
import type { Failure, MockRequest, RecordedRequest } from './mock-route';
import { ARCHIVED_PROPERTY_ID, PROPERTY_ID } from './portfolio-backend';
import { NOW } from './fixtures';

const EXPENSES_ROUTE =
  /\/api\/v1\/accounts\/[^/]+\/(?:properties\/[^/]+\/)?expenses/;
const EXPENSE_PATH =
  /^\/accounts\/[^/]+\/(?:properties\/([^/]+)\/)?expenses(?:\/([^/]+))?$/;
const CATEGORIES = [
  'maintenance',
  'utilities',
  'insurance',
  'condominium',
  'taxes',
  'other',
];

export const REPAIR_ID = 'expense-1';
export const INSURANCE_ID = 'expense-3';

interface StoredExpense {
  amount: number;
  category: string;
  createdAt: string;
  currency: string;
  description: string | null;
  expenseDate: string;
  id: string;
  propertyId: string;
  updatedAt: string;
}

export interface Expenses {
  expenses: StoredExpense[];
  // Answers the next change with this error instead of applying it.
  failNext: Failure | null;
  requests: (RecordedRequest & { key: string | null })[];
}

function stored(
  id: string,
  propertyId: string,
  category: string,
  expenseDate: string,
  amount: number,
  description: string | null,
): StoredExpense {
  return {
    amount,
    category,
    createdAt: NOW,
    currency: 'EUR',
    description,
    expenseDate,
    id,
    propertyId,
    updatedAt: NOW,
  };
}

export function createExpenses(): Expenses {
  return {
    expenses: [
      stored(
        REPAIR_ID,
        PROPERTY_ID,
        'maintenance',
        '2026-12-02',
        48_000,
        'Canalizador, fuga na cozinha',
      ),
      stored(
        'expense-2',
        PROPERTY_ID,
        'condominium',
        '2026-11-15',
        6_260,
        null,
      ),
      stored(
        INSURANCE_ID,
        ARCHIVED_PROPERTY_ID,
        'insurance',
        '2026-11-03',
        31_000,
        'Seguro anual',
      ),
      stored('expense-4', PROPERTY_ID, 'taxes', '2025-05-31', 89_000, 'IMI'),
    ],
    failNext: null,
    requests: [],
  };
}

function totalsOf(expenses: readonly StoredExpense[]) {
  return {
    amount: expenses.reduce((sum, expense) => sum + expense.amount, 0),
    byCategory: Object.fromEntries(
      CATEGORIES.map((category) => [
        category,
        expenses
          .filter((expense) => expense.category === category)
          .reduce((sum, expense) => sum + expense.amount, 0),
      ]),
    ),
    count: expenses.length,
  };
}

interface ExpensesContext {
  expenses: Expenses;
  nextId: (prefix: string) => string;
  // Expenses created per request key, to answer a repeated request with the same expense.
  recorded: Map<string, StoredExpense>;
}

function expenseList(
  { expenses }: ExpensesContext,
  { route, url }: MockRequest,
  propertyId: string | undefined,
): Promise<void> {
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');
  const category = url.searchParams.get('category');
  const property = propertyId ?? url.searchParams.get('propertyId');

  const matching = expenses.expenses
    .filter(
      (expense) =>
        (from === null || expense.expenseDate >= from) &&
        (to === null || expense.expenseDate <= to) &&
        (category === null || expense.category === category) &&
        (property === null || expense.propertyId === property),
    )
    .sort((first, second) =>
      second.expenseDate.localeCompare(first.expenseDate),
    );

  return listPage(route, matching, { totals: totalsOf(matching) });
}

function createExpense(
  { expenses, nextId, recorded }: ExpensesContext,
  { body, key, route }: MockRequest,
  propertyId: string | undefined,
): Promise<void> {
  const repeated = key ? recorded.get(key) : undefined;

  if (repeated) return data(route, repeated, 201);

  const created = stored(
    nextId('expense'),
    propertyId ?? '',
    String(body.category),
    String(body.expenseDate),
    Number(body.amount),
    textOrNull(body, 'description'),
  );

  expenses.expenses.push(created);

  if (key) recorded.set(key, created);

  return data(route, created, 201);
}

function answerExpenses(
  context: ExpensesContext,
  request: MockRequest,
): Promise<void> {
  const [, propertyId, expenseId] = EXPENSE_PATH.exec(request.path) ?? [];

  if (expenseId === undefined) {
    return request.method === 'GET'
      ? expenseList(context, request, propertyId)
      : createExpense(context, request, propertyId);
  }

  const { expenses } = context;
  const found = expenses.expenses.find((expense) => expense.id === expenseId);

  if (!found) return notFound(request.route);

  return recordItem(request, found, {
    remove: () => {
      expenses.expenses = expenses.expenses.filter(
        (expense) => expense !== found,
      );
    },
  });
}

// Answers the expense endpoints. Register it last so that it takes these paths.
export async function mockExpenses(
  page: Page,
  expenses: Expenses,
): Promise<void> {
  const context = { expenses, nextId: idSequence(), recorded: new Map() };

  await page.route(EXPENSES_ROUTE, (route) => {
    const request = readRequest(route);

    expenses.requests.push({ ...recordOf(request), key: request.key });

    return queuedFailure(expenses, request) ?? answerExpenses(context, request);
  });
}
