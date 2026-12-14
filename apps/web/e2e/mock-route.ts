import type { Request, Route } from '@playwright/test';
import { API_BASE_PATH } from '@rent-hub/contracts';

import { IDEMPOTENCY_KEY_HEADER, NOW } from './fixtures';

export type Fields = Record<string, unknown>;

/** A request to a mocked endpoint, read once. */
export interface MockRequest {
  // The JSON body, or an empty object when the request has none.
  readonly body: Fields;
  readonly key: string | null;
  readonly method: string;
  // The path below the API base path, such as /accounts/own/expenses.
  readonly path: string;
  // The JSON body as sent, or null when the request has none or is not JSON.
  readonly rawBody: Fields | null;
  readonly request: Request;
  readonly route: Route;
  readonly url: URL;
}

/** A failure a test queues for the next write request. */
export interface Failure {
  code: string;
  fields?: string[];
  status: number;
}

/** Answers the request, or returns null to let the next handler try. */
export type MockHandler<Context> = (context: Context, request: MockRequest) => Promise<void> | null;

function jsonBody(request: Request): Fields | null {
  try {
    return (request.postDataJSON() ?? null) as Fields | null;
  } catch {
    return null;
  }
}

export function readRequest(route: Route): MockRequest {
  const request = route.request();
  const url = new URL(request.url());
  const rawBody = jsonBody(request);

  return {
    body: rawBody ?? {},
    key: request.headers()[IDEMPOTENCY_KEY_HEADER] ?? null,
    method: request.method(),
    path: url.pathname.replace(API_BASE_PATH, ''),
    rawBody,
    request,
    route,
    url,
  };
}

export function error(
  route: Route,
  status: number,
  code: string,
  fields: string[] = [],
): Promise<void> {
  return route.fulfill({
    json: {
      error: {
        code,
        details: {
          fields: fields.map((field) => ({ code: 'INVALID', field })),
        },
        message: code,
      },
    },
    status,
  });
}

/** Fails a write request once with the failure the test queued, if there is one. */
export function queuedFailure(
  holder: { failNext: Failure | null },
  { method, route }: MockRequest,
): Promise<void> | null {
  if (method === 'GET' || holder.failNext === null) return null;

  const { code, fields, status } = holder.failNext;

  holder.failNext = null;

  return error(route, status, code, fields);
}

/** Lets the first handler that answers the request answer it. */
export function answerWith<Context>(
  context: Context,
  request: MockRequest,
  handlers: readonly MockHandler<Context>[],
  otherwise: () => Promise<void> = () => request.route.fallback(),
): Promise<void> {
  for (const handler of handlers) {
    const answer = handler(context, request);

    if (answer !== null) return answer;
  }

  return otherwise();
}

/** Makes identifiers such as expense-new-1 for created records. */
export function idSequence(): (prefix: string) => string {
  let sequence = 0;

  return (prefix) => {
    sequence += 1;

    return `${prefix}-new-${sequence}`;
  };
}

export function data(route: Route, value: unknown, status = 200) {
  return route.fulfill({ json: { data: value }, status });
}

export function listPage(
  route: Route,
  value: unknown[],
  extra: Fields = {},
  nextCursor: string | null = null,
) {
  return route.fulfill({
    json: { data: value, page: { nextCursor }, ...extra },
  });
}

export function noContent(route: Route): Promise<void> {
  return route.fulfill({ status: 204 });
}

export function notFound(route: Route): Promise<void> {
  return error(route, 404, 'NOT_FOUND');
}

/** The text field of a body, or null when it is missing or not text. */
export function textOrNull(body: Fields, name: string): string | null {
  const value = body[name];

  return typeof value === 'string' ? value : null;
}

/** A request as the record mocks keep it for the tests to check. */
export interface RecordedRequest {
  body: Fields | null;
  method: string;
  path: string;
  query: string;
}

export function recordOf({ method, path, rawBody, url }: MockRequest): RecordedRequest {
  return { body: rawBody, method, path, query: url.search };
}

interface RecordItemOptions<Stored> {
  // Runs after a change is applied, to keep the record consistent.
  changed?: (record: Stored) => void;
  // The record as the API answers it.
  present?: (record: Stored) => unknown;
  remove: () => void;
}

/** Deletes, changes or answers one stored record, as every record endpoint does. */
export function recordItem<Stored extends object>(
  { method, rawBody, route }: MockRequest,
  found: Stored,
  { changed, present = (record) => record, remove }: RecordItemOptions<Stored>,
): Promise<void> {
  if (method === 'DELETE') {
    remove();

    return noContent(route);
  }

  if (method === 'PATCH') {
    Object.assign(found, rawBody, { updatedAt: NOW });
    changed?.(found);
  }

  return data(route, present(found));
}
