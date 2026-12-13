import { HttpHeaderEnum, HttpMethodEnum, MediaTypeEnum } from '@rent-hub/contracts';

import { isObject } from '../../index.ts';

/** Sends one HTTP request; the Worker's global `fetch` in production. */
export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

const GRAPHQL_URL = 'https://api.cloudflare.com/client/v4/graphql';

const BEARER_PREFIX = 'Bearer ';

// The names that wrap the account in every answer.
const FieldEnum = {
  ACCOUNTS: 'accounts',
  DATA: 'data',
  ERRORS: 'errors',
  VIEWER: 'viewer',
} as const;

// Every group of a query fits well below this; Cloudflare caps each node's records.
export const GROUP_LIMIT = 10_000;

const USAGE_READ_ERROR = 'UsageReadError';

const USAGE_READ_MESSAGE = 'The Cloudflare usage could not be read';

function failure(): Error {
  const error = new Error(USAGE_READ_MESSAGE);

  error.name = USAGE_READ_ERROR;

  return error;
}

export function property(value: unknown, key: string): unknown {
  return isObject(value) ? value[key] : undefined;
}

export function groups(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function count(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

// The one account of the answer, or a failure for an error or an unexpected shape.
function accountOf(body: unknown): unknown {
  const errors = property(body, FieldEnum.ERRORS);

  if (Array.isArray(errors) && errors.length) throw failure();

  const [account] = groups(
    property(property(property(body, FieldEnum.DATA), FieldEnum.VIEWER), FieldEnum.ACCOUNTS),
  );

  if (!isObject(account)) throw failure();

  return account;
}

/** Asks Cloudflare's GraphQL Analytics API one question and returns the account it answers about. */
export async function queryAccount(
  fetcher: Fetcher,
  apiToken: string,
  query: string,
  variables: Readonly<Record<string, string>>,
): Promise<unknown> {
  const response = await fetcher(GRAPHQL_URL, {
    body: JSON.stringify({ query, variables }),
    headers: {
      [HttpHeaderEnum.AUTHORIZATION]: `${BEARER_PREFIX}${apiToken}`,
      [HttpHeaderEnum.CONTENT_TYPE]: MediaTypeEnum.JSON,
    },
    method: HttpMethodEnum.POST,
  });

  if (!response.ok) throw failure();

  return accountOf(await response.json());
}
