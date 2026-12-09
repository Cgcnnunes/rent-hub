import type { Page } from '@playwright/test';

import { error } from './backend';
import { ARCHIVED_PROPERTY_ID, PROPERTY_ID } from './portfolio-backend';

const EXPENSES_ROUTE =
  /\/api\/v1\/accounts\/[^/]+\/(?:properties\/[^/]+\/)?expenses/;
const EXPENSE_PATH =
  /^\/accounts\/[^/]+\/(?:properties\/([^/]+)\/)?expenses(?:\/([^/]+))?$/;
const KEY_HEADER = 'idempotency-key';
const NOW = '2026-12-08T12:00:00.000Z';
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

type Fields = Record<string, unknown>;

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
  failNext: { code: string; fields?: string[]; status: number } | null;
  requests: {
    body: Fields | null;
    key: string | null;
    method: string;
    path: string;
    query: string;
  }[];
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

// Answers the expense endpoints. Register it last so that it takes these paths.
export async function mockExpenses(
  page: Page,
  expenses: Expenses,
): Promise<void> {
  const recorded = new Map<string, StoredExpense>();

  let sequence = 0;

  await page.route(EXPENSES_ROUTE, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace('/api/v1', '');
    const method = request.method();
    const key = request.headers()[KEY_HEADER] ?? null;
    const [, propertyId, expenseId] = EXPENSE_PATH.exec(path) ?? [];

    expenses.requests.push({
      body: (request.postDataJSON() ?? null) as Fields | null,
      key,
      method,
      path,
      query: url.search,
    });

    if (method !== 'GET' && expenses.failNext) {
      const { code, fields, status } = expenses.failNext;

      expenses.failNext = null;

      return error(route, status, code, fields);
    }

    if (expenseId === undefined && method === 'GET') {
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

      return route.fulfill({
        json: {
          data: matching,
          page: { nextCursor: null },
          totals: totalsOf(matching),
        },
      });
    }

    if (expenseId === undefined) {
      const repeated = key ? recorded.get(key) : undefined;

      if (repeated) {
        return route.fulfill({ json: { data: repeated }, status: 201 });
      }

      const fields = request.postDataJSON() as Fields;

      sequence += 1;

      const created = stored(
        `expense-new-${sequence}`,
        propertyId ?? '',
        String(fields.category),
        String(fields.expenseDate),
        Number(fields.amount),
        typeof fields.description === 'string' ? fields.description : null,
      );

      expenses.expenses.push(created);

      if (key) recorded.set(key, created);

      return route.fulfill({ json: { data: created }, status: 201 });
    }

    const found = expenses.expenses.find((expense) => expense.id === expenseId);

    if (!found) return error(route, 404, 'NOT_FOUND');

    if (method === 'DELETE') {
      expenses.expenses = expenses.expenses.filter(
        (expense) => expense !== found,
      );

      return route.fulfill({ status: 204 });
    }

    if (method === 'PATCH') {
      Object.assign(found, request.postDataJSON() as Fields, {
        updatedAt: NOW,
      });
    }

    return route.fulfill({ json: { data: found } });
  });
}
