import {
  EXPENSE_DESCRIPTION_MAXIMUM_LENGTH,
  IDEMPOTENCY_KEY_HEADER,
  IDEMPOTENCY_KEY_PATTERN,
} from '@rent-hub/contracts';
import type {
  ExpenseFields,
  ExpenseListResponse,
  ExpenseResponse,
} from '@rent-hub/contracts';

import { accountApiError } from './account-routes.ts';
import { ExpenseError } from './application/expenses/expense-service.ts';
import type {
  ExpenseChanges,
  ExpenseList,
  ExpensePeriod,
  ExpenseService,
} from './application/expenses/expense-service.ts';
import type { RequireUser } from './auth-routes.ts';
import { isDate } from './domain/contracts.ts';
import {
  isExpenseAmount,
  isExpenseCategory,
  isExpenseCurrency,
} from './domain/expenses.ts';
import {
  apiNotFound,
  conflict,
  forbidden,
  malformedRequest,
} from './errors.ts';
import type { ApiError } from './errors.ts';
import {
  IDENTIFIER_PATTERN,
  createReader,
  defined,
  finish,
  optionalText,
  requiredText,
} from './field-reader.ts';
import type { Input, Reader } from './field-reader.ts';
import { API_BASE_PATH } from './handler.ts';
import type { Route } from './handler.ts';
import {
  CREATED_STATUS,
  DELETE_METHOD,
  GET_METHOD,
  PATCH_METHOD,
  POST_METHOD,
} from './http.ts';
import { INVALID_CODE, REQUIRED_CODE, readJsonObject } from './request-body.ts';
import { createUserRoutes, json, noContent } from './user-routes.ts';
import type { RouteDefinition } from './user-routes.ts';

const ACCOUNT_PATH = `${API_BASE_PATH}/accounts/:accountId`;
const PROPERTY_EXPENSES_PATH = `${ACCOUNT_PATH}/properties/:propertyId/expenses`;
const EXPENSES_PATH = `${ACCOUNT_PATH}/expenses`;
const EXPENSE_PATH = `${EXPENSES_PATH}/:expenseId`;

const AMOUNT_FIELD = 'amount';
const CATEGORY_FIELD = 'category';
const CURRENCY_FIELD = 'currency';
const DESCRIPTION_FIELD = 'description';
const EXPENSE_DATE_FIELD = 'expenseDate';
const EXPENSE_FIELDS = [
  AMOUNT_FIELD,
  CATEGORY_FIELD,
  CURRENCY_FIELD,
  DESCRIPTION_FIELD,
  EXPENSE_DATE_FIELD,
];

const FROM_PARAMETER = 'from';
const TO_PARAMETER = 'to';
const PROPERTY_PARAMETER = 'propertyId';
const PERIOD_PARAMETERS = [CATEGORY_FIELD, FROM_PARAMETER, TO_PARAMETER];
const ACCOUNT_PARAMETERS = [...PERIOD_PARAMETERS, PROPERTY_PARAMETER];

const DATE_LENGTH = 10;
const CATEGORY_MAXIMUM_LENGTH = 20;
const LAST_PAGE = { nextCursor: null };

function toApiError(error: unknown): ApiError | null {
  if (!(error instanceof ExpenseError)) return accountApiError(error);

  switch (error.reason) {
    case 'archived':
      return conflict(
        'ARCHIVED',
        'Restore this property from the archive before recording an expense.',
      );
    case 'documents':
      return conflict(
        'DOCUMENTS_ATTACHED',
        'Move or delete the attached documents first.',
      );
    case 'forbidden':
      return forbidden();
    case 'key_reused':
      return conflict(
        'IDEMPOTENCY_KEY_REUSED',
        'This request key was already used for a different request.',
      );
    case 'not_found':
      return apiNotFound();
  }
}

function amountField(reader: Reader): number | undefined {
  const value = reader.input[AMOUNT_FIELD];

  if (value === undefined || value === null) {
    if (value === null || !reader.partial) {
      reader.problems.push({ code: REQUIRED_CODE, field: AMOUNT_FIELD });
    }

    return undefined;
  }

  if (!isExpenseAmount(value)) {
    reader.problems.push({ code: INVALID_CODE, field: AMOUNT_FIELD });

    return undefined;
  }

  return value;
}

function readFields(input: Input, partial: boolean): ExpenseChanges {
  const reader = createReader(input, EXPENSE_FIELDS, partial);

  const amount = amountField(reader);

  const category = requiredText(
    reader,
    CATEGORY_FIELD,
    CATEGORY_MAXIMUM_LENGTH,
    isExpenseCategory,
  );

  const expenseDate = requiredText(
    reader,
    EXPENSE_DATE_FIELD,
    DATE_LENGTH,
    isDate,
  );

  const description = optionalText(
    reader,
    DESCRIPTION_FIELD,
    EXPENSE_DESCRIPTION_MAXIMUM_LENGTH,
  );

  const currency = input[CURRENCY_FIELD];

  // Only euros exist; a request may say so, and nothing else.
  if (currency !== undefined && !isExpenseCurrency(currency)) {
    reader.problems.push({ code: INVALID_CODE, field: CURRENCY_FIELD });
  }

  finish(reader);

  return defined({
    amount,
    category: isExpenseCategory(category) ? category : undefined,
    description,
    expenseDate,
  });
}

function parseNew(input: Input): ExpenseFields {
  const { amount, category, description, expenseDate } = readFields(
    input,
    false,
  );

  if (
    amount === undefined ||
    category === undefined ||
    expenseDate === undefined
  ) {
    throw malformedRequest();
  }

  return { amount, category, description: description ?? null, expenseDate };
}

// The key a client sends so that a repeated request records the expense only once.
function requestKey(request: Request): string | null {
  const key = request.headers.get(IDEMPOTENCY_KEY_HEADER);

  if (key !== null && !IDEMPOTENCY_KEY_PATTERN.test(key)) {
    throw malformedRequest();
  }

  return key;
}

function requireKnownParameters(url: URL, known: string[]): void {
  for (const name of url.searchParams.keys()) {
    if (!known.includes(name) || url.searchParams.getAll(name).length > 1) {
      throw malformedRequest();
    }
  }
}

function dateParameter(url: URL, name: string): string | null {
  const value = url.searchParams.get(name);

  if (value !== null && !isDate(value)) throw malformedRequest();

  return value;
}

function readPeriod(url: URL, known: string[]): ExpensePeriod {
  requireKnownParameters(url, known);

  const category = url.searchParams.get(CATEGORY_FIELD);

  const from = dateParameter(url, FROM_PARAMETER);

  const to = dateParameter(url, TO_PARAMETER);

  if (category !== null && !isExpenseCategory(category)) {
    throw malformedRequest();
  }

  if (from !== null && to !== null && from > to) throw malformedRequest();

  return { category, from, to };
}

function readProperty(url: URL): string | null {
  const propertyId = url.searchParams.get(PROPERTY_PARAMETER);

  if (propertyId !== null && !IDENTIFIER_PATTERN.test(propertyId)) {
    throw malformedRequest();
  }

  return propertyId;
}

function listBody(list: ExpenseList): ExpenseListResponse {
  return { data: list.expenses, page: LAST_PAGE, totals: list.totals };
}

export function createExpenseRoutes(
  expenses: ExpenseService,
  requireUser: RequireUser,
  appOrigin: string,
): Route {
  const routes: RouteDefinition[] = [
    {
      async handle({ parameters, url, user }) {
        return json(
          listBody(
            await expenses.listForProperty(
              user,
              parameters.accountId,
              parameters.propertyId,
              readPeriod(url, PERIOD_PARAMETERS),
            ),
          ),
        );
      },
      method: GET_METHOD,
      pattern: PROPERTY_EXPENSES_PATH,
    },
    {
      async handle({ parameters, request, user }) {
        const key = requestKey(request);

        const body: ExpenseResponse = {
          data: await expenses.create(
            user,
            parameters.accountId,
            parameters.propertyId,
            parseNew(await readJsonObject(request)),
            key,
          ),
        };

        return json(body, CREATED_STATUS);
      },
      method: POST_METHOD,
      pattern: PROPERTY_EXPENSES_PATH,
    },
    {
      async handle({ parameters, url, user }) {
        const period = readPeriod(url, ACCOUNT_PARAMETERS);

        return json(
          listBody(
            await expenses.list(user, parameters.accountId, {
              ...period,
              propertyId: readProperty(url),
            }),
          ),
        );
      },
      method: GET_METHOD,
      pattern: EXPENSES_PATH,
    },
    {
      async handle({ parameters, user }) {
        const body: ExpenseResponse = {
          data: await expenses.get(
            user,
            parameters.accountId,
            parameters.expenseId,
          ),
        };

        return json(body);
      },
      method: GET_METHOD,
      pattern: EXPENSE_PATH,
    },
    {
      async handle({ parameters, request, user }) {
        const body: ExpenseResponse = {
          data: await expenses.update(
            user,
            parameters.accountId,
            parameters.expenseId,
            readFields(await readJsonObject(request), true),
          ),
        };

        return json(body);
      },
      method: PATCH_METHOD,
      pattern: EXPENSE_PATH,
    },
    {
      async handle({ parameters, user }) {
        await expenses.remove(user, parameters.accountId, parameters.expenseId);

        return noContent();
      },
      method: DELETE_METHOD,
      pattern: EXPENSE_PATH,
    },
  ];

  return createUserRoutes(routes, requireUser, appOrigin, toApiError);
}
