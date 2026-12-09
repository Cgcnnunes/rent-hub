import { EXPENSE_CURRENCY, MAINTENANCE_STATUSES } from '@rent-hub/contracts';
import type {
  Expense,
  Maintenance,
  MaintenanceFields,
  MaintenanceRequest,
  MaintenanceStatus,
} from '@rent-hub/contracts';

import { apiRequest, dataOf, isObject, parseNothing } from './api';
import type { ApiResult } from './api';
import { expenseOf } from './expenses-api';

const GET_METHOD = 'GET';

const POST_METHOD = 'POST';

const PUT_METHOD = 'PUT';

const PATCH_METHOD = 'PATCH';

const DELETE_METHOD = 'DELETE';

const STATUS_PARAMETER = 'status';

const PROPERTY_PARAMETER = 'propertyId';

export const TITLE_FIELD = 'title';

export const REPORTED_DATE_FIELD = 'reportedDate';

export const PLANNED_DATE_FIELD = 'plannedDate';

export const COMPLETED_DATE_FIELD = 'completedDate';

export const ESTIMATED_AMOUNT_FIELD = 'estimatedAmount';

export const MAINTENANCE_CHANGED_CODE = 'MAINTENANCE_CHANGED';

export const INVALID_STATUS_CHANGE_CODE = 'INVALID_STATUS_CHANGE';

export const EXPENSE_ALREADY_LINKED_CODE = 'EXPENSE_ALREADY_LINKED';

export const EXPENSE_OTHER_PROPERTY_CODE = 'EXPENSE_OTHER_PROPERTY';

// Which records a list shows; a null leaves that choice open.
export interface MaintenanceFilters {
  propertyId: string | null;
  status: MaintenanceStatus | null;
}

export const NO_FILTERS: MaintenanceFilters = {
  propertyId: null,
  status: null,
};

export function statusOf(value: unknown): MaintenanceStatus | null {
  return MAINTENANCE_STATUSES.find((status) => status === value) ?? null;
}

function isOptionalText(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isOptionalNumber(value: unknown): value is number | null {
  return value === null || typeof value === 'number';
}

// The linked expenses; null when the member cannot read expenses, undefined when the answer is unreadable.
function expensesOf(value: unknown): Expense[] | null | undefined {
  if (value === null) return null;

  if (!Array.isArray(value)) return undefined;

  const expenses: Expense[] = [];

  for (const entry of value) {
    const expense = expenseOf(entry);

    if (!expense) return undefined;

    expenses.push(expense);
  }

  return expenses;
}

function maintenanceOf(value: unknown): Maintenance | null {
  if (!isObject(value)) return null;

  const status = statusOf(value.status);

  const expenses = expensesOf(value.expenses);

  const { actualAmount, completedDate, createdAt, currency, description } =
    value;

  const { estimatedAmount, id, plannedDate, propertyId, reportedDate } = value;

  const { title, updatedAt } = value;

  if (
    !status ||
    expenses === undefined ||
    !isOptionalNumber(actualAmount) ||
    !isOptionalText(completedDate) ||
    typeof createdAt !== 'string' ||
    currency !== EXPENSE_CURRENCY ||
    !isOptionalText(description) ||
    !isOptionalNumber(estimatedAmount) ||
    typeof id !== 'string' ||
    !isOptionalText(plannedDate) ||
    typeof propertyId !== 'string' ||
    typeof reportedDate !== 'string' ||
    typeof title !== 'string' ||
    typeof updatedAt !== 'string'
  ) {
    return null;
  }

  return {
    actualAmount,
    completedDate,
    createdAt,
    currency: EXPENSE_CURRENCY,
    description,
    estimatedAmount,
    expenses,
    id,
    plannedDate,
    propertyId,
    reportedDate,
    status,
    title,
    updatedAt,
  };
}

function parseMaintenance(value: unknown): Maintenance | null {
  return maintenanceOf(dataOf(value));
}

function parseList(value: unknown): Maintenance[] | null {
  const data = dataOf(value);

  if (!Array.isArray(data)) return null;

  const records: Maintenance[] = [];

  for (const entry of data) {
    const record = maintenanceOf(entry);

    if (!record) return null;

    records.push(record);
  }

  return records;
}

function listPath(accountId: string): string {
  return `/accounts/${accountId}/maintenance`;
}

function recordPath(accountId: string, maintenanceId: string): string {
  return `${listPath(accountId)}/${maintenanceId}`;
}

function linkPath(
  accountId: string,
  maintenanceId: string,
  expenseId: string,
): string {
  return `${recordPath(accountId, maintenanceId)}/expenses/${expenseId}`;
}

function queryOf(filters: MaintenanceFilters): string {
  const query = new URLSearchParams();

  if (filters.status) query.set(STATUS_PARAMETER, filters.status);

  if (filters.propertyId) query.set(PROPERTY_PARAMETER, filters.propertyId);

  const text = query.toString();

  return text === '' ? '' : `?${text}`;
}

// Lists maintenance records with the newest reported date first.
export function listMaintenance(
  accountId: string,
  filters: MaintenanceFilters = NO_FILTERS,
): Promise<ApiResult<Maintenance[]>> {
  return apiRequest(
    GET_METHOD,
    `${listPath(accountId)}${queryOf(filters)}`,
    parseList,
  );
}

export function getMaintenance(
  accountId: string,
  maintenanceId: string,
): Promise<ApiResult<Maintenance>> {
  return apiRequest(
    GET_METHOD,
    recordPath(accountId, maintenanceId),
    parseMaintenance,
  );
}

// A new record is open until someone says otherwise.
export function createMaintenance(
  accountId: string,
  propertyId: string,
  fields: MaintenanceFields,
): Promise<ApiResult<Maintenance>> {
  return apiRequest(
    POST_METHOD,
    `/accounts/${accountId}/properties/${propertyId}/maintenance`,
    parseMaintenance,
    fields,
  );
}

export function updateMaintenance(
  accountId: string,
  maintenanceId: string,
  changes: MaintenanceRequest,
): Promise<ApiResult<Maintenance>> {
  return apiRequest(
    PATCH_METHOD,
    recordPath(accountId, maintenanceId),
    parseMaintenance,
    changes,
  );
}

export function deleteMaintenance(
  accountId: string,
  maintenanceId: string,
): Promise<ApiResult<true>> {
  return apiRequest(
    DELETE_METHOD,
    recordPath(accountId, maintenanceId),
    parseNothing,
  );
}

// Makes an expense an actual cost of the record; the answer is the record with it.
export function linkExpense(
  accountId: string,
  maintenanceId: string,
  expenseId: string,
): Promise<ApiResult<Maintenance>> {
  return apiRequest(
    PUT_METHOD,
    linkPath(accountId, maintenanceId, expenseId),
    parseMaintenance,
  );
}

// Removes the link; the expense itself stays as it is.
export function unlinkExpense(
  accountId: string,
  maintenanceId: string,
  expenseId: string,
): Promise<ApiResult<Maintenance>> {
  return apiRequest(
    DELETE_METHOD,
    linkPath(accountId, maintenanceId, expenseId),
    parseMaintenance,
  );
}
