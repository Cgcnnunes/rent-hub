import { HttpMethodEnum, QueryParameterEnum } from '@rent-hub/contracts';
import type {
  ExpenseCategory,
  ExpenseReportResponse,
  PaymentReportResponse,
  PortfolioReportResponse,
} from '@rent-hub/contracts';

import { accountApiError } from './account-routes.ts';
import { ReportForbiddenError } from './application/reports/index.ts';
import type {
  ReportScope,
  ReportService,
} from './application/reports/index.ts';
import type { RequireUser } from './auth-routes.ts';
import { isExpenseCategory, reportYear } from './domain/index.ts';
import { forbidden, malformedRequest } from './errors.ts';
import type { ApiError } from './errors.ts';
import type { Route } from './handler.ts';
import { ACCOUNT_PATH } from './route-path.ts';
import { identifierParameter, requireKnownParameters } from './request-body.ts';
import { createUserRoutes, json } from './user-routes.ts';

const REPORTS_PATH = `${ACCOUNT_PATH}/reports`;

const SCOPE_PARAMETERS: readonly string[] = [
  QueryParameterEnum.PROPERTY_ID,
  QueryParameterEnum.YEAR,
];

const EXPENSE_PARAMETERS: readonly string[] = [
  ...SCOPE_PARAMETERS,
  QueryParameterEnum.CATEGORY,
];

function toApiError(error: unknown): ApiError | null {
  return error instanceof ReportForbiddenError
    ? forbidden()
    : accountApiError(error);
}

// The year is required; a property narrows the report to that property.
function readScope(url: URL, known: readonly string[]): ReportScope {
  requireKnownParameters(url, known);

  const year = reportYear(url.searchParams.get(QueryParameterEnum.YEAR) ?? '');

  if (year === null) throw malformedRequest();

  return {
    propertyId: identifierParameter(url, QueryParameterEnum.PROPERTY_ID),
    year,
  };
}

function readCategory(url: URL): ExpenseCategory | null {
  const category = url.searchParams.get(QueryParameterEnum.CATEGORY);

  if (category === null) return null;

  if (!isExpenseCategory(category)) throw malformedRequest();

  return category;
}

export function createReportRoutes(
  reports: ReportService,
  requireUser: RequireUser,
  appOrigin: string,
): Route {
  return createUserRoutes(
    [
      {
        async handle({ parameters, url, user }) {
          const body: PaymentReportResponse = {
            data: await reports.payments(
              user,
              parameters.accountId,
              readScope(url, SCOPE_PARAMETERS),
            ),
          };

          return json(body);
        },
        method: HttpMethodEnum.GET,
        pattern: `${REPORTS_PATH}/payments`,
      },
      {
        async handle({ parameters, url, user }) {
          const scope = readScope(url, EXPENSE_PARAMETERS);

          const body: ExpenseReportResponse = {
            data: await reports.expenses(user, parameters.accountId, {
              ...scope,
              category: readCategory(url),
            }),
          };

          return json(body);
        },
        method: HttpMethodEnum.GET,
        pattern: `${REPORTS_PATH}/expenses`,
      },
      {
        async handle({ parameters, url, user }) {
          const body: PortfolioReportResponse = {
            data: await reports.portfolio(
              user,
              parameters.accountId,
              readScope(url, SCOPE_PARAMETERS),
            ),
          };

          return json(body);
        },
        method: HttpMethodEnum.GET,
        pattern: `${REPORTS_PATH}/portfolio`,
      },
    ],
    requireUser,
    appOrigin,
    toApiError,
  );
}
