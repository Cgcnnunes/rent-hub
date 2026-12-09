import {
  MAINTENANCE_DESCRIPTION_MAXIMUM_LENGTH,
  MAINTENANCE_TITLE_MAXIMUM_LENGTH,
} from '@rent-hub/contracts';
import type {
  FieldError,
  Maintenance,
  MaintenanceListResponse,
  MaintenanceResponse,
  MaintenanceStatus,
} from '@rent-hub/contracts';

import { accountApiError } from './account-routes.ts';
import { MaintenanceError } from './application/maintenance/maintenance-service.ts';
import type {
  MaintenanceChanges,
  MaintenanceService,
  NewMaintenance,
} from './application/maintenance/maintenance-service.ts';
import type { RequireUser } from './auth-routes.ts';
import { isDate } from './domain/contracts.ts';
import { isExpenseCurrency } from './domain/expenses.ts';
import {
  isMaintenanceEstimate,
  isMaintenanceStatus,
} from './domain/maintenance.ts';
import type { MaintenanceProblem } from './domain/maintenance.ts';
import {
  apiNotFound,
  conflict,
  forbidden,
  malformedRequest,
  validationFailed,
} from './errors.ts';
import type { ApiError } from './errors.ts';
import {
  IDENTIFIER_PATTERN,
  createReader,
  defined,
  finish,
  optionalNumber,
  optionalText,
  requiredText,
} from './field-reader.ts';
import type { Input } from './field-reader.ts';
import { API_BASE_PATH } from './handler.ts';
import type { Route } from './handler.ts';
import {
  CREATED_STATUS,
  DELETE_METHOD,
  GET_METHOD,
  PATCH_METHOD,
  POST_METHOD,
  PUT_METHOD,
} from './http.ts';
import { INVALID_CODE, REQUIRED_CODE, readJsonObject } from './request-body.ts';
import { createUserRoutes, json, noContent } from './user-routes.ts';
import type { RouteDefinition } from './user-routes.ts';

const ACCOUNT_PATH = `${API_BASE_PATH}/accounts/:accountId`;
const PROPERTY_MAINTENANCE_PATH = `${ACCOUNT_PATH}/properties/:propertyId/maintenance`;
const MAINTENANCE_LIST_PATH = `${ACCOUNT_PATH}/maintenance`;
const MAINTENANCE_PATH = `${MAINTENANCE_LIST_PATH}/:maintenanceId`;
const MAINTENANCE_EXPENSE_PATH = `${MAINTENANCE_PATH}/expenses/:expenseId`;

const COMPLETED_DATE_FIELD = 'completedDate';
const CURRENCY_FIELD = 'currency';
const DESCRIPTION_FIELD = 'description';
const ESTIMATED_AMOUNT_FIELD = 'estimatedAmount';
const PLANNED_DATE_FIELD = 'plannedDate';
const REPORTED_DATE_FIELD = 'reportedDate';
const STATUS_FIELD = 'status';
const TITLE_FIELD = 'title';
const MAINTENANCE_FIELDS = [
  COMPLETED_DATE_FIELD,
  CURRENCY_FIELD,
  DESCRIPTION_FIELD,
  ESTIMATED_AMOUNT_FIELD,
  PLANNED_DATE_FIELD,
  REPORTED_DATE_FIELD,
  STATUS_FIELD,
  TITLE_FIELD,
];

const PROPERTY_PARAMETER = 'propertyId';
const PROPERTY_LIST_PARAMETERS = [STATUS_FIELD];
const ACCOUNT_LIST_PARAMETERS = [STATUS_FIELD, PROPERTY_PARAMETER];

const DATE_LENGTH = 10;
const STATUS_MAXIMUM_LENGTH = 20;
const LAST_PAGE = { nextCursor: null };

function toFieldError(problem: MaintenanceProblem): FieldError {
  return {
    code: problem.kind === 'missing' ? REQUIRED_CODE : INVALID_CODE,
    field: problem.field,
  };
}

function toApiError(error: unknown): ApiError | null {
  if (!(error instanceof MaintenanceError)) return accountApiError(error);

  switch (error.reason) {
    case 'archived':
      return conflict(
        'ARCHIVED',
        'Restore this property from the archive before adding maintenance.',
      );
    case 'changed':
      return conflict(
        'MAINTENANCE_CHANGED',
        'This maintenance record changed meanwhile. Read it again and repeat.',
      );
    case 'documents':
      return conflict(
        'DOCUMENTS_ATTACHED',
        'Move or delete the attached documents first.',
      );
    case 'expense_linked':
      return conflict(
        'EXPENSE_ALREADY_LINKED',
        'This expense is already the cost of another maintenance record.',
      );
    case 'expense_property':
      return conflict(
        'EXPENSE_OTHER_PROPERTY',
        'This expense belongs to another property.',
      );
    case 'forbidden':
      return forbidden();
    case 'invalid':
      return validationFailed(error.problems.map(toFieldError));
    case 'not_found':
      return apiNotFound();
    case 'status':
      return conflict(
        'INVALID_STATUS_CHANGE',
        'A completed or cancelled maintenance record can only be reopened.',
      );
  }
}

function statusOf(value: string | undefined): MaintenanceStatus | undefined {
  return isMaintenanceStatus(value) ? value : undefined;
}

function readFields(input: Input, partial: boolean): MaintenanceChanges {
  const reader = createReader(input, MAINTENANCE_FIELDS, partial);

  const title = requiredText(
    reader,
    TITLE_FIELD,
    MAINTENANCE_TITLE_MAXIMUM_LENGTH,
  );

  const reportedDate = requiredText(
    reader,
    REPORTED_DATE_FIELD,
    DATE_LENGTH,
    isDate,
  );

  const description = optionalText(
    reader,
    DESCRIPTION_FIELD,
    MAINTENANCE_DESCRIPTION_MAXIMUM_LENGTH,
  );

  const plannedDate = optionalText(
    reader,
    PLANNED_DATE_FIELD,
    DATE_LENGTH,
    isDate,
  );

  const estimatedAmount = optionalNumber(
    reader,
    ESTIMATED_AMOUNT_FIELD,
    isMaintenanceEstimate,
  );

  // The status and the completion date are never required: a new record is open without them.
  const state = createReader(input, MAINTENANCE_FIELDS, true);

  const status = requiredText(
    state,
    STATUS_FIELD,
    STATUS_MAXIMUM_LENGTH,
    isMaintenanceStatus,
  );

  const completedDate = optionalText(
    state,
    COMPLETED_DATE_FIELD,
    DATE_LENGTH,
    isDate,
  );

  const currency = input[CURRENCY_FIELD];

  // Only euros exist; a request may say so, and nothing else.
  if (currency !== undefined && !isExpenseCurrency(currency)) {
    reader.problems.push({ code: INVALID_CODE, field: CURRENCY_FIELD });
  }

  reader.problems.push(
    ...state.problems.filter((problem) =>
      [STATUS_FIELD, COMPLETED_DATE_FIELD].includes(problem.field),
    ),
  );

  finish(reader);

  return defined({
    completedDate,
    description,
    estimatedAmount,
    plannedDate,
    reportedDate,
    status: statusOf(status),
    title,
  });
}

function parseNew(input: Input): NewMaintenance {
  const fields = readFields(input, false);

  const { reportedDate, title } = fields;

  if (reportedDate === undefined || title === undefined) {
    throw malformedRequest();
  }

  return {
    ...fields,
    description: fields.description ?? null,
    estimatedAmount: fields.estimatedAmount ?? null,
    plannedDate: fields.plannedDate ?? null,
    reportedDate,
    title,
  };
}

function readStatus(url: URL, known: string[]): MaintenanceStatus | null {
  for (const name of url.searchParams.keys()) {
    if (!known.includes(name) || url.searchParams.getAll(name).length > 1) {
      throw malformedRequest();
    }
  }

  const status = url.searchParams.get(STATUS_FIELD);

  if (status !== null && !isMaintenanceStatus(status)) {
    throw malformedRequest();
  }

  return status;
}

function readProperty(url: URL): string | null {
  const propertyId = url.searchParams.get(PROPERTY_PARAMETER);

  if (propertyId !== null && !IDENTIFIER_PATTERN.test(propertyId)) {
    throw malformedRequest();
  }

  return propertyId;
}

function listBody(records: Maintenance[]): MaintenanceListResponse {
  return { data: records, page: LAST_PAGE };
}

function body(record: Maintenance): MaintenanceResponse {
  return { data: record };
}

export function createMaintenanceRoutes(
  maintenance: MaintenanceService,
  requireUser: RequireUser,
  appOrigin: string,
): Route {
  const routes: RouteDefinition[] = [
    {
      async handle({ parameters, url, user }) {
        return json(
          listBody(
            await maintenance.listForProperty(
              user,
              parameters.accountId,
              parameters.propertyId,
              { status: readStatus(url, PROPERTY_LIST_PARAMETERS) },
            ),
          ),
        );
      },
      method: GET_METHOD,
      pattern: PROPERTY_MAINTENANCE_PATH,
    },
    {
      async handle({ parameters, request, user }) {
        return json(
          body(
            await maintenance.create(
              user,
              parameters.accountId,
              parameters.propertyId,
              parseNew(await readJsonObject(request)),
            ),
          ),
          CREATED_STATUS,
        );
      },
      method: POST_METHOD,
      pattern: PROPERTY_MAINTENANCE_PATH,
    },
    {
      async handle({ parameters, url, user }) {
        const status = readStatus(url, ACCOUNT_LIST_PARAMETERS);

        return json(
          listBody(
            await maintenance.list(user, parameters.accountId, {
              propertyId: readProperty(url),
              status,
            }),
          ),
        );
      },
      method: GET_METHOD,
      pattern: MAINTENANCE_LIST_PATH,
    },
    {
      async handle({ parameters, user }) {
        return json(
          body(
            await maintenance.get(
              user,
              parameters.accountId,
              parameters.maintenanceId,
            ),
          ),
        );
      },
      method: GET_METHOD,
      pattern: MAINTENANCE_PATH,
    },
    {
      async handle({ parameters, request, user }) {
        return json(
          body(
            await maintenance.update(
              user,
              parameters.accountId,
              parameters.maintenanceId,
              readFields(await readJsonObject(request), true),
            ),
          ),
        );
      },
      method: PATCH_METHOD,
      pattern: MAINTENANCE_PATH,
    },
    {
      async handle({ parameters, user }) {
        await maintenance.remove(
          user,
          parameters.accountId,
          parameters.maintenanceId,
        );

        return noContent();
      },
      method: DELETE_METHOD,
      pattern: MAINTENANCE_PATH,
    },
    {
      async handle({ parameters, user }) {
        return json(
          body(
            await maintenance.linkExpense(
              user,
              parameters.accountId,
              parameters.maintenanceId,
              parameters.expenseId,
            ),
          ),
        );
      },
      method: PUT_METHOD,
      pattern: MAINTENANCE_EXPENSE_PATH,
    },
    {
      async handle({ parameters, user }) {
        return json(
          body(
            await maintenance.unlinkExpense(
              user,
              parameters.accountId,
              parameters.maintenanceId,
              parameters.expenseId,
            ),
          ),
        );
      },
      method: DELETE_METHOD,
      pattern: MAINTENANCE_EXPENSE_PATH,
    },
  ];

  return createUserRoutes(routes, requireUser, appOrigin, toApiError);
}
