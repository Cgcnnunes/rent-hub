import {
  API_BASE_PATH,
  EXPENSE_DESCRIPTION_MAXIMUM_LENGTH,
  ErrorCodeEnum,
  FieldErrorCodeEnum,
  HttpHeaderEnum,
  HttpMethodEnum,
  HttpStatusEnum,
  IDEMPOTENCY_KEY_PATTERN,
  IDENTIFIER_PATTERN,
  QueryParameterEnum,
  RequestFieldEnum,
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
  createReader,
  defined,
  finish,
  optionalText,
  requiredText,
} from './field-reader.ts';
import type { Input, Reader } from './field-reader.ts';
import type { Route } from './handler.ts';
import { readJsonObject } from './request-body.ts';
import { createUserRoutes, json, noContent } from './user-routes.ts';
import type { RouteDefinition } from './user-routes.ts';

const ACCOUNT_PATH = `${API_BASE_PATH}/accounts/:accountId`;
const PROPERTY_EXPENSES_PATH = `${ACCOUNT_PATH}/properties/:propertyId/expenses`;
const EXPENSES_PATH = `${ACCOUNT_PATH}/expenses`;
const EXPENSE_PATH = `${EXPENSES_PATH}/:expenseId`;

const EXPENSE_FIELDS = [
  RequestFieldEnum.AMOUNT,
  RequestFieldEnum.CATEGORY,
  RequestFieldEnum.CURRENCY,
  RequestFieldEnum.DESCRIPTION,
  RequestFieldEnum.EXPENSE_DATE,
];

const PERIOD_PARAMETERS = [
  RequestFieldEnum.CATEGORY,
  QueryParameterEnum.FROM,
  QueryParameterEnum.TO,
];
const ACCOUNT_PARAMETERS = [
  ...PERIOD_PARAMETERS,
  QueryParameterEnum.PROPERTY_ID,
];

const DATE_LENGTH = 10;
const CATEGORY_MAXIMUM_LENGTH = 20;
const LAST_PAGE = { nextCursor: null };

function toApiError(error: unknown): ApiError | null {
  if (!(error instanceof ExpenseError)) return accountApiError(error);

  switch (error.reason) {
    case 'archived':
      return conflict(
        ErrorCodeEnum.ARCHIVED,
        'Restore this property from the archive before recording an expense.',
      );
    case 'documents':
      return conflict(
        ErrorCodeEnum.DOCUMENTS_ATTACHED,
        'Move or delete the attached documents first.',
      );
    case 'forbidden':
      return forbidden();
    case 'key_reused':
      return conflict(
        ErrorCodeEnum.IDEMPOTENCY_KEY_REUSED,
        'This request key was already used for a different request.',
      );
    case 'not_found':
      return apiNotFound();
  }
}

function amountField(reader: Reader): number | undefined {
  const value = reader.input[RequestFieldEnum.AMOUNT];

  if (value === undefined || value === null) {
    if (value === null || !reader.partial) {
      reader.problems.push({
        code: FieldErrorCodeEnum.REQUIRED,
        field: RequestFieldEnum.AMOUNT,
      });
    }

    return undefined;
  }

  if (!isExpenseAmount(value)) {
    reader.problems.push({
      code: FieldErrorCodeEnum.INVALID,
      field: RequestFieldEnum.AMOUNT,
    });

    return undefined;
  }

  return value;
}

function readFields(input: Input, partial: boolean): ExpenseChanges {
  const reader = createReader(input, EXPENSE_FIELDS, partial);

  const amount = amountField(reader);

  const category = requiredText(
    reader,
    RequestFieldEnum.CATEGORY,
    CATEGORY_MAXIMUM_LENGTH,
    isExpenseCategory,
  );

  const expenseDate = requiredText(
    reader,
    RequestFieldEnum.EXPENSE_DATE,
    DATE_LENGTH,
    isDate,
  );

  const description = optionalText(
    reader,
    RequestFieldEnum.DESCRIPTION,
    EXPENSE_DESCRIPTION_MAXIMUM_LENGTH,
  );

  const currency = input[RequestFieldEnum.CURRENCY];

  // Only euros exist; a request may say so, and nothing else.
  if (currency !== undefined && !isExpenseCurrency(currency)) {
    reader.problems.push({
      code: FieldErrorCodeEnum.INVALID,
      field: RequestFieldEnum.CURRENCY,
    });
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
  const key = request.headers.get(HttpHeaderEnum.IDEMPOTENCY_KEY);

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

  const category = url.searchParams.get(QueryParameterEnum.CATEGORY);

  const from = dateParameter(url, QueryParameterEnum.FROM);

  const to = dateParameter(url, QueryParameterEnum.TO);

  if (category !== null && !isExpenseCategory(category)) {
    throw malformedRequest();
  }

  if (from !== null && to !== null && from > to) throw malformedRequest();

  return { category, from, to };
}

function readProperty(url: URL): string | null {
  const propertyId = url.searchParams.get(QueryParameterEnum.PROPERTY_ID);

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
      method: HttpMethodEnum.GET,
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

        return json(body, HttpStatusEnum.CREATED);
      },
      method: HttpMethodEnum.POST,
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
      method: HttpMethodEnum.GET,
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
      method: HttpMethodEnum.GET,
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
      method: HttpMethodEnum.PATCH,
      pattern: EXPENSE_PATH,
    },
    {
      async handle({ parameters, user }) {
        await expenses.remove(user, parameters.accountId, parameters.expenseId);

        return noContent();
      },
      method: HttpMethodEnum.DELETE,
      pattern: EXPENSE_PATH,
    },
  ];

  return createUserRoutes(routes, requireUser, appOrigin, toApiError);
}
