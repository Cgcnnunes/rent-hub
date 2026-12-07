import type { FieldError } from '@rent-hub/contracts';

import {
  malformedRequest,
  payloadTooLarge,
  unsupportedMediaType,
  validationFailed,
} from './errors.ts';
import {
  CONTENT_LENGTH_HEADER,
  CONTENT_TYPE_HEADER,
  JSON_MEDIA_TYPE,
} from './http.ts';

const MAXIMUM_BODY_BYTES = 65_536;

const MEDIA_TYPE_SEPARATOR = ';';

export const UNKNOWN_FIELD_CODE = 'UNKNOWN_FIELD';

export const REQUIRED_CODE = 'REQUIRED';

export const INVALID_CODE = 'INVALID';

export type FieldValidator = (value: string) => string | null;

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function readText(request: Request): Promise<string> {
  const mediaType = request.headers
    .get(CONTENT_TYPE_HEADER)
    ?.split(MEDIA_TYPE_SEPARATOR)[0]
    .trim()
    .toLowerCase();

  if (mediaType !== JSON_MEDIA_TYPE) throw unsupportedMediaType();

  if (Number(request.headers.get(CONTENT_LENGTH_HEADER)) > MAXIMUM_BODY_BYTES) {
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

export async function readJsonObject(
  request: Request,
): Promise<Record<string, unknown>> {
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
    if (!names.has(field)) problems.push({ code: UNKNOWN_FIELD_CODE, field });
  }

  const values = new Map<string, string>();

  for (const [field, validate] of Object.entries<FieldValidator>(validators)) {
    const value = body[field];

    if (typeof value !== 'string' || value.length === 0) {
      problems.push({ code: REQUIRED_CODE, field });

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
