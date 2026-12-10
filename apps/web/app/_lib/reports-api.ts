import {
  AREAS,
  CURRENCY,
  HttpMethodEnum,
  QueryParameterEnum,
} from '@rent-hub/contracts';
import type {
  ActivityEntry,
  ExpenseCategoryTotal,
  ExpenseMonthTotal,
  ExpenseReport,
  OverdueRentEntry,
  PaymentReport,
  PortfolioReport,
  PortfolioReportProperty,
  RentFigures,
  RentGap,
  RentMonthFigures,
} from '@rent-hub/contracts';

import { apiRequest, dataOf, isObject, isOptionalText } from './api';
import type { ApiResult } from './api';
import { allOf, oneOf, partyOf, periodOf } from './contracts-api';
import { categoryOf } from './expenses-api';
import { roomOf } from './notifications-api';

// One page of the account's activity, newest first.
export interface ActivityPage {
  entries: ActivityEntry[];
  nextCursor: string | null;
}

function areNumbers(...values: unknown[]): boolean {
  return values.every((value) => typeof value === 'number');
}

function rentFiguresOf(value: unknown): RentFigures | null {
  if (!isObject(value)) return null;

  const { netRentDue, originalRent, received, reductions } = value;

  return areNumbers(netRentDue, originalRent, received, reductions)
    ? {
        netRentDue: Number(netRentDue),
        originalRent: Number(originalRent),
        received: Number(received),
        reductions: Number(reductions),
      }
    : null;
}

function rentMonthOf(value: unknown): RentMonthFigures | null {
  const figures = rentFiguresOf(value);

  return figures && isObject(value) && typeof value.month === 'string'
    ? { ...figures, month: value.month }
    : null;
}

function rentGapOf(value: unknown): RentGap | null {
  const period = periodOf(value);

  if (!period || !isObject(value)) return null;

  const property = partyOf(value.property);

  const room = roomOf(value.room);

  return property &&
    (room !== null || value.room === null) &&
    typeof value.contractId === 'string'
    ? { ...period, contractId: value.contractId, property, room }
    : null;
}

export function overdueEntryOf(value: unknown): OverdueRentEntry | null {
  if (!isObject(value)) return null;

  const property = partyOf(value.property);

  const room = roomOf(value.room);

  const { contractId, dueDate, expectedRentId, remainingAmount } = value;

  return property &&
    (room !== null || value.room === null) &&
    typeof contractId === 'string' &&
    typeof dueDate === 'string' &&
    typeof expectedRentId === 'string' &&
    typeof remainingAmount === 'number'
    ? { contractId, dueDate, expectedRentId, property, remainingAmount, room }
    : null;
}

export function paymentReportOf(value: unknown): PaymentReport | null {
  if (!isObject(value) || value.currency !== CURRENCY) return null;

  const gaps = allOf(value.gaps, rentGapOf);

  const months = allOf(value.months, rentMonthOf);

  const overdue = allOf(value.overdue, overdueEntryOf);

  const totals = rentFiguresOf(value.totals);

  const { overdueTotal, year } = value;

  return gaps && months && overdue && totals && areNumbers(overdueTotal, year)
    ? {
        currency: CURRENCY,
        gaps,
        months,
        overdue,
        overdueTotal: Number(overdueTotal),
        totals,
        year: Number(year),
      }
    : null;
}

function expenseMonthOf(value: unknown): ExpenseMonthTotal | null {
  if (!isObject(value)) return null;

  const { month, total } = value;

  return typeof month === 'string' && typeof total === 'number'
    ? { month, total }
    : null;
}

function categoryTotalOf(value: unknown): ExpenseCategoryTotal | null {
  if (!isObject(value)) return null;

  const category = categoryOf(value.category);

  const { total } = value;

  return category && typeof total === 'number' ? { category, total } : null;
}

export function expenseReportOf(value: unknown): ExpenseReport | null {
  if (!isObject(value) || value.currency !== CURRENCY) return null;

  const categories = allOf(value.categories, categoryTotalOf);

  const months = allOf(value.months, expenseMonthOf);

  const { total, year } = value;

  return categories && months && areNumbers(total, year)
    ? {
        categories,
        currency: CURRENCY,
        months,
        total: Number(total),
        year: Number(year),
      }
    : null;
}

function reportPropertyOf(value: unknown): PortfolioReportProperty | null {
  if (!isObject(value)) return null;

  const { activeContracts, archived, contractsEnding, contractsStarting } =
    value;

  const { id, name, roomCount } = value;

  return areNumbers(
    activeContracts,
    contractsEnding,
    contractsStarting,
    roomCount,
  ) &&
    typeof archived === 'boolean' &&
    typeof id === 'string' &&
    typeof name === 'string'
    ? {
        activeContracts: Number(activeContracts),
        archived,
        contractsEnding: Number(contractsEnding),
        contractsStarting: Number(contractsStarting),
        id,
        name,
        roomCount: Number(roomCount),
      }
    : null;
}

export function portfolioReportOf(value: unknown): PortfolioReport | null {
  if (!isObject(value)) return null;

  const properties = allOf(value.properties, reportPropertyOf);

  return properties && typeof value.year === 'number'
    ? { properties, year: value.year }
    : null;
}

export function activityEntryOf(value: unknown): ActivityEntry | null {
  if (!isObject(value)) return null;

  const area = value.area === null ? null : oneOf(AREAS, value.area);

  const { action, actorUserId, id, occurredAt, resourceId, resourceType } =
    value;

  return area !== undefined &&
    typeof action === 'string' &&
    isOptionalText(actorUserId) &&
    typeof id === 'string' &&
    typeof occurredAt === 'string' &&
    typeof resourceId === 'string' &&
    typeof resourceType === 'string'
    ? { action, actorUserId, area, id, occurredAt, resourceId, resourceType }
    : null;
}

function parseActivityPage(value: unknown): ActivityPage | null {
  if (!isObject(value) || !isObject(value.page)) return null;

  const entries = allOf(value.data, activityEntryOf);

  const { nextCursor } = value.page;

  return entries && isOptionalText(nextCursor) ? { entries, nextCursor } : null;
}

function reportPath(accountId: string, report: string, year: number): string {
  const query = new URLSearchParams({
    [QueryParameterEnum.YEAR]: String(year),
  });

  return `/accounts/${accountId}/reports/${report}?${query.toString()}`;
}

// The reports of one calendar year.
export const ReportEnum = {
  EXPENSES: 'expenses',
  PAYMENTS: 'payments',
  PORTFOLIO: 'portfolio',
} as const;

export function getPaymentReport(
  accountId: string,
  year: number,
): Promise<ApiResult<PaymentReport>> {
  return apiRequest(
    HttpMethodEnum.GET,
    reportPath(accountId, ReportEnum.PAYMENTS, year),
    (value) => paymentReportOf(dataOf(value)),
  );
}

export function getExpenseReport(
  accountId: string,
  year: number,
): Promise<ApiResult<ExpenseReport>> {
  return apiRequest(
    HttpMethodEnum.GET,
    reportPath(accountId, ReportEnum.EXPENSES, year),
    (value) => expenseReportOf(dataOf(value)),
  );
}

export function getPortfolioReport(
  accountId: string,
  year: number,
): Promise<ApiResult<PortfolioReport>> {
  return apiRequest(
    HttpMethodEnum.GET,
    reportPath(accountId, ReportEnum.PORTFOLIO, year),
    (value) => portfolioReportOf(dataOf(value)),
  );
}

// Lists the activity the member may see, newest first; the cursor asks for older entries.
export function listActivity(
  accountId: string,
  cursor: string | null,
): Promise<ApiResult<ActivityPage>> {
  const query = cursor
    ? `?${new URLSearchParams({ [QueryParameterEnum.CURSOR]: cursor }).toString()}`
    : '';

  return apiRequest(
    HttpMethodEnum.GET,
    `/accounts/${accountId}/activity${query}`,
    parseActivityPage,
  );
}
