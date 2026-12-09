import {
  ACCESS_LEVELS,
  AREAS,
  DATE_FORMATS,
  IDEMPOTENCY_KEY_HEADER,
  LOCALES,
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

const API_BASE_PATH = '/api/v1';

const JSON_MEDIA_TYPE = 'application/json';

const NO_CONTENT_STATUS = 204;

const GET_METHOD = 'GET';

const POST_METHOD = 'POST';

const NETWORK_STATUS = 0;

export const UNAUTHORIZED_STATUS = 401;

export const NETWORK_ERROR_CODE = 'NETWORK_ERROR';

export const INVALID_RESPONSE_CODE = 'INVALID_RESPONSE';

export const RATE_LIMITED_CODE = 'RATE_LIMITED';

export const INVALID_CREDENTIALS_CODE = 'INVALID_CREDENTIALS';

export const EMAIL_NOT_VERIFIED_CODE = 'EMAIL_NOT_VERIFIED';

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

  const { timeZone } = data;

  if (!dateFormat || !locale || !theme || typeof timeZone !== 'string') {
    return null;
  }

  return { dateFormat, locale, theme, timeZone };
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
    : INVALID_RESPONSE_CODE;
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
    return failure(response.status, INVALID_RESPONSE_CODE);
  }
}

// Downloads a file. A refusal still arrives as JSON and is read like any other.
export async function apiDownload(path: string): Promise<ApiResult<Blob>> {
  const response = await send(GET_METHOD, path, {});

  if (!response) return failure(NETWORK_STATUS, NETWORK_ERROR_CODE);

  if (!response.ok) return failureOf(response);

  try {
    return { data: await response.blob(), ok: true };
  } catch {
    return failure(NETWORK_STATUS, NETWORK_ERROR_CODE);
  }
}

// Sends a file as the request body; the headers say what it is.
export function apiUpload<Data>(
  path: string,
  parse: Parser<Data>,
  file: Blob,
  headers: Record<string, string>,
): Promise<ApiResult<Data>> {
  return apiSend(POST_METHOD, path, parse, headers, file);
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

  if (body !== undefined) headers['content-type'] = JSON_MEDIA_TYPE;

  if (idempotencyKey !== undefined) {
    headers[IDEMPOTENCY_KEY_HEADER] = idempotencyKey;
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

  if (!response) return failure(NETWORK_STATUS, NETWORK_ERROR_CODE);

  let payload: unknown = null;

  if (response.status !== NO_CONTENT_STATUS) {
    try {
      payload = await response.json();
    } catch {
      return failure(response.status, INVALID_RESPONSE_CODE);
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
    ? failure(response.status, INVALID_RESPONSE_CODE)
    : { data, ok: true };
}
