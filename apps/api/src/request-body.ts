import type { FieldError } from '@rent-hub/contracts';
import {
  FieldErrorCodeEnum,
  HttpHeaderEnum,
  IDEMPOTENCY_KEY_PATTERN,
  IDENTIFIER_PATTERN,
  MediaTypeEnum,
  QueryParameterEnum,
} from '@rent-hub/contracts';

import { DEFAULT_PAGE_SIZE, MAXIMUM_PAGE_SIZE } from './application/index.ts';
import type { PageRequest } from './application/index.ts';
import { isDate } from './domain/index.ts';
import {
  malformedRequest,
  payloadTooLarge,
  unsupportedMediaType,
  validationFailed,
} from './errors.ts';

const MAXIMUM_BODY_BYTES = 65_536;

const PAGE_PARAMETERS: readonly string[] = [QueryParameterEnum.CURSOR, QueryParameterEnum.LIMIT];

const LIMIT_PATTERN = /^[1-9]\d{0,2}$/;

export const MEDIA_TYPE_SEPARATOR = ';';

export type FieldValidator = (value: string) => string | null;

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function readText(request: Request): Promise<string> {
  const mediaType = request.headers
    .get(HttpHeaderEnum.CONTENT_TYPE)
    ?.split(MEDIA_TYPE_SEPARATOR)[0]
    .trim()
    .toLowerCase();

  if (mediaType !== MediaTypeEnum.JSON) throw unsupportedMediaType();

  if (Number(request.headers.get(HttpHeaderEnum.CONTENT_LENGTH)) > MAXIMUM_BODY_BYTES) {
    throw payloadTooLarge();
  }

  if (!request.body) throw malformedRequest();

  const reader = request.body.getReader();

  const decoder = new TextDecoder('utf-8', { fatal: true });

  let size = 0;

  let text = '';

  for (;;) {
    const { done, value } = await reader.read();

    if (done) break;

    size += value.byteLength;

    if (size > MAXIMUM_BODY_BYTES) {
      await reader.cancel();

      throw payloadTooLarge();
    }

    try {
      text += decoder.decode(value, { stream: true });
    } catch {
      throw malformedRequest();
    }
  }

  return text;
}

export async function readJsonObject(request: Request): Promise<Record<string, unknown>> {
  let body: unknown;

  try {
    body = JSON.parse(await readText(request));
  } catch (error) {
    if (error instanceof SyntaxError) throw malformedRequest();

    throw error;
  }

  if (!isObject(body)) throw malformedRequest();

  return body;
}

export async function readFields<Field extends string>(
  request: Request,
  validators: Record<Field, FieldValidator>,
): Promise<Record<Field, string>> {
  const body = await readJsonObject(request);

  const problems: FieldError[] = [];

  const names = new Set<string>(Object.keys(validators));

  for (const field of Object.keys(body)) {
    if (!names.has(field)) problems.push({ code: FieldErrorCodeEnum.UNKNOWN_FIELD, field });
  }

  const values = new Map<string, string>();

  for (const [field, validate] of Object.entries<FieldValidator>(validators)) {
    const value = body[field];

    if (typeof value !== 'string' || value.length === 0) {
      problems.push({ code: FieldErrorCodeEnum.REQUIRED, field });

      continue;
    }

    const code = validate(value);

    if (code) problems.push({ code, field });
    else values.set(field, value);
  }

  if (problems.length > 0) throw validationFailed(problems);

  const result: Partial<Record<Field, string>> = {};

  for (const field of Object.keys(validators)) {
    if (isField(field, validators)) result[field] = values.get(field);
  }

  if (!isComplete(result, validators)) throw malformedRequest();

  return result;
}

function isField<Field extends string>(
  name: string,
  validators: Record<Field, FieldValidator>,
): name is Field {
  return Object.hasOwn(validators, name);
}

function isComplete<Field extends string>(
  result: Partial<Record<Field, string>>,
  validators: Record<Field, FieldValidator>,
): result is Record<Field, string> {
  return Object.keys(validators).every(
    (field) => isField(field, validators) && typeof result[field] === 'string',
  );
}

// The key a client sends so that a repeated request changes the records only once.
export function requestKey(request: Request): string | null {
  const key = request.headers.get(HttpHeaderEnum.IDEMPOTENCY_KEY);

  if (key !== null && !IDEMPOTENCY_KEY_PATTERN.test(key)) {
    throw malformedRequest();
  }

  return key;
}

// An identifier given in the query; any other value is a malformed request.
export function identifierParameter(url: URL, name: string): string | null {
  const value = url.searchParams.get(name);

  if (value !== null && !IDENTIFIER_PATTERN.test(value)) {
    throw malformedRequest();
  }

  return value;
}

// Every query parameter must be one of the known names, given once; anything else is a malformed request.
export function requireKnownParameters(url: URL, known: readonly string[]): void {
  for (const name of url.searchParams.keys()) {
    if (!known.includes(name) || url.searchParams.getAll(name).length > 1) {
      throw malformedRequest();
    }
  }
}

// A calendar date given in the query, as YYYY-MM-DD; any other value is a malformed request.
export function dateParameter(url: URL, name: string): string | null {
  const value = url.searchParams.get(name);

  if (value !== null && !isDate(value)) throw malformedRequest();

  return value;
}

/** Which page of a list is asked for. A list's own filters are given as its other known parameters. */
export function readPage(url: URL, filters: readonly string[] = []): PageRequest {
  requireKnownParameters(url, [...PAGE_PARAMETERS, ...filters]);

  const cursor = identifierParameter(url, QueryParameterEnum.CURSOR);

  const rawLimit = url.searchParams.get(QueryParameterEnum.LIMIT);

  if (rawLimit !== null && !LIMIT_PATTERN.test(rawLimit)) throw malformedRequest();

  const limit = rawLimit === null ? DEFAULT_PAGE_SIZE : Number(rawLimit);

  if (limit > MAXIMUM_PAGE_SIZE) throw malformedRequest();

  return { cursor, limit };
}
