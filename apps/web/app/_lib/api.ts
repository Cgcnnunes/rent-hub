import {
  ACCESS_LEVELS,
  API_BASE_PATH,
  AREAS,
  DATE_FORMATS,
  HttpHeaderEnum,
  HttpMethodEnum,
  HttpStatusEnum,
  LOCALES,
  MediaTypeEnum,
  THEMES,
} from '@rent-hub/contracts';
import type {
  AccountSettings,
  AccountSummary,
  AreaAccess,
  DatePeriod,
  DepositBalanceDetails,
  Preferences,
  UserSummary,
} from '@rent-hub/contracts';

const NETWORK_STATUS = 0;

// Failures that the website records itself, when no answer from the API could be read.
export const ClientErrorCodeEnum = {
  INVALID_RESPONSE: 'INVALID_RESPONSE',
  NETWORK_ERROR: 'NETWORK_ERROR',
} as const;

export interface ApiFailure {
  code: string;
  // The deposit balances behind a refused change that needs confirmation; null otherwise.
  balances: DepositBalanceDetails | null;
  // Periods that other signed contracts hold on the same space; empty unless signing was refused for them.
  conflicts: readonly DatePeriod[];
  // Names of the fields a validation failure rejected; empty otherwise.
  fields: readonly string[];
  ok: false;
  status: number;
}

export interface ApiSuccess<Data> {
  data: Data;
  ok: true;
}

export type ApiResult<Data> = ApiFailure | ApiSuccess<Data>;

type Parser<Data> = (value: unknown) => Data | null;

type JsonObject = Record<string, unknown>;

export function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function oneOf<Value extends string>(
  values: readonly Value[],
  value: unknown,
): Value | null {
  return values.find((candidate) => candidate === value) ?? null;
}

export function dataOf(value: unknown): unknown {
  return isObject(value) ? value.data : undefined;
}

export function isOptionalText(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

export function isOptionalNumber(value: unknown): value is number | null {
  return value === null || typeof value === 'number';
}

export function listOf<Item>(
  parse: (value: unknown) => Item | null,
): (value: unknown) => Item[] | null {
  return (value) => {
    const data = dataOf(value);

    if (!Array.isArray(data)) return null;

    const items: Item[] = [];

    for (const entry of data) {
      const item = parse(entry);

      if (!item) return null;

      items.push(item);
    }

    return items;
  };
}

export function parseAccess(value: unknown): AreaAccess | null {
  if (!isObject(value)) return null;

  const levels = AREAS.map((area) => oneOf(ACCESS_LEVELS, value[area]));

  const [
    properties,
    tenants,
    contracts,
    payments,
    expenses,
    maintenance,
    documents,
    notifications,
    activity,
  ] = levels;

  if (
    !properties ||
    !tenants ||
    !contracts ||
    !payments ||
    !expenses ||
    !maintenance ||
    !documents ||
    !notifications ||
    !activity
  ) {
    return null;
  }

  return {
    activity,
    contracts,
    documents,
    expenses,
    maintenance,
    notifications,
    payments,
    properties,
    tenants,
  };
}

function parseAccount(value: unknown): AccountSummary | null {
  if (!isObject(value)) return null;

  const access = parseAccess(value.access);

  const role = oneOf(['member', 'owner'] as const, value.role);

  const { id, name } = value;

  if (
    !access ||
    !role ||
    typeof id !== 'string' ||
    (name !== null && typeof name !== 'string')
  ) {
    return null;
  }

  return { access, id, name, role };
}

export function parseUser(value: unknown): UserSummary | null {
  const data = dataOf(value);

  if (
    !isObject(data) ||
    typeof data.email !== 'string' ||
    typeof data.id !== 'string'
  ) {
    return null;
  }

  return { email: data.email, id: data.id };
}

export function parseAccounts(value: unknown): AccountSummary[] | null {
  const data = dataOf(value);

  if (!Array.isArray(data)) return null;

  const accounts: AccountSummary[] = [];

  for (const item of data) {
    const account = parseAccount(item);

    if (!account) return null;

    accounts.push(account);
  }

  return accounts;
}

export function parsePreferences(value: unknown): Preferences | null {
  const data = dataOf(value);

  if (!isObject(data)) return null;

  const dateFormat = oneOf(DATE_FORMATS, data.dateFormat);

  const locale = oneOf(LOCALES, data.locale);

  const theme = oneOf(THEMES, data.theme);

  const { notifyOverdueRent, notifyRenewalReminders, timeZone } = data;

  if (
    !dateFormat ||
    !locale ||
    !theme ||
    typeof notifyOverdueRent !== 'boolean' ||
    typeof notifyRenewalReminders !== 'boolean' ||
    typeof timeZone !== 'string'
  ) {
    return null;
  }

  return {
    dateFormat,
    locale,
    notifyOverdueRent,
    notifyRenewalReminders,
    theme,
    timeZone,
  };
}

export function parseSettings(value: unknown): AccountSettings | null {
  const data = dataOf(value);

  if (!isObject(data)) return null;

  const { name } = data;

  return name === null || typeof name === 'string' ? { name } : null;
}

export function parseNothing(): true {
  return true;
}

function failure(
  status: number,
  code: string,
  fields: readonly string[] = [],
  conflicts: readonly DatePeriod[] = [],
  balances: DepositBalanceDetails | null = null,
): ApiFailure {
  return { balances, code, conflicts, fields, ok: false, status };
}

function errorDetails(value: unknown): unknown {
  const error = isObject(value) ? value.error : undefined;

  return isObject(error) ? error.details : undefined;
}

function errorConflicts(value: unknown): DatePeriod[] {
  const details = errorDetails(value);

  const conflicts = isObject(details) ? details.conflicts : undefined;

  if (!Array.isArray(conflicts)) return [];

  return conflicts.flatMap((entry: unknown) =>
    isObject(entry) &&
    typeof entry.endDate === 'string' &&
    typeof entry.startDate === 'string'
      ? [{ endDate: entry.endDate, startDate: entry.startDate }]
      : [],
  );
}

function errorBalances(value: unknown): DepositBalanceDetails | null {
  const details = errorDetails(value);

  const balances = isObject(details) ? details.balances : undefined;

  return isObject(balances) &&
    typeof balances.currentBalance === 'number' &&
    typeof balances.resultingBalance === 'number'
    ? {
        currentBalance: balances.currentBalance,
        resultingBalance: balances.resultingBalance,
      }
    : null;
}

function errorFields(value: unknown): string[] {
  const details = errorDetails(value);

  const fields = isObject(details) ? details.fields : undefined;

  if (!Array.isArray(fields)) return [];

  return fields.flatMap((entry: unknown) =>
    isObject(entry) && typeof entry.field === 'string' ? [entry.field] : [],
  );
}

function errorCode(value: unknown): string {
  const error = isObject(value) ? value.error : undefined;

  return isObject(error) && typeof error.code === 'string'
    ? error.code
    : ClientErrorCodeEnum.INVALID_RESPONSE;
}

async function send(
  method: string,
  path: string,
  headers: Record<string, string>,
  body?: BodyInit,
): Promise<Response | null> {
  try {
    return await fetch(`${API_BASE_PATH}${path}`, {
      body,
      credentials: 'same-origin',
      headers,
      method,
    });
  } catch {
    return null;
  }
}

async function failureOf(response: Response): Promise<ApiFailure> {
  try {
    const payload: unknown = await response.json();

    return failure(
      response.status,
      errorCode(payload),
      errorFields(payload),
      errorConflicts(payload),
      errorBalances(payload),
    );
  } catch {
    return failure(response.status, ClientErrorCodeEnum.INVALID_RESPONSE);
  }
}

// Downloads a file. A refusal still arrives as JSON and is read like any other.
export async function apiDownload(path: string): Promise<ApiResult<Blob>> {
  const response = await send(HttpMethodEnum.GET, path, {});

  if (!response)
    return failure(NETWORK_STATUS, ClientErrorCodeEnum.NETWORK_ERROR);

  if (!response.ok) return failureOf(response);

  try {
    return { data: await response.blob(), ok: true };
  } catch {
    return failure(NETWORK_STATUS, ClientErrorCodeEnum.NETWORK_ERROR);
  }
}

// Sends a file as the request body; the headers say what it is.
export function apiUpload<Data>(
  path: string,
  parse: Parser<Data>,
  file: Blob,
  headers: Record<string, string>,
): Promise<ApiResult<Data>> {
  return apiSend(HttpMethodEnum.POST, path, parse, headers, file);
}

export function apiRequest<Data>(
  method: string,
  path: string,
  parse: Parser<Data>,
  body?: unknown,
  // Sent with a request that records money, so that sending it again records nothing new.
  idempotencyKey?: string,
): Promise<ApiResult<Data>> {
  const headers: Record<string, string> = {};

  if (body !== undefined) headers['content-type'] = MediaTypeEnum.JSON;

  if (idempotencyKey !== undefined) {
    headers[HttpHeaderEnum.IDEMPOTENCY_KEY] = idempotencyKey;
  }

  return apiSend(
    method,
    path,
    parse,
    headers,
    body === undefined ? undefined : JSON.stringify(body),
  );
}

async function apiSend<Data>(
  method: string,
  path: string,
  parse: Parser<Data>,
  headers: Record<string, string>,
  body?: BodyInit,
): Promise<ApiResult<Data>> {
  const response = await send(method, path, headers, body);

  if (!response)
    return failure(NETWORK_STATUS, ClientErrorCodeEnum.NETWORK_ERROR);

  let payload: unknown = null;

  if (response.status !== HttpStatusEnum.NO_CONTENT) {
    try {
      payload = await response.json();
    } catch {
      return failure(response.status, ClientErrorCodeEnum.INVALID_RESPONSE);
    }
  }

  if (!response.ok) {
    return failure(
      response.status,
      errorCode(payload),
      errorFields(payload),
      errorConflicts(payload),
      errorBalances(payload),
    );
  }

  const data = parse(payload);

  return data === null
    ? failure(response.status, ClientErrorCodeEnum.INVALID_RESPONSE)
    : { data, ok: true };
}
