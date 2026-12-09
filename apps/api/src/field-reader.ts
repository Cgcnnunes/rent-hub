import type { FieldError } from '@rent-hub/contracts';
import { FieldErrorCodeEnum, RequestFieldEnum } from '@rent-hub/contracts';

import { validationFailed } from './errors.ts';

export const IDENTIFIER_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export type Input = Record<string, unknown>;

export interface Reader {
  input: Input;
  partial: boolean;
  problems: FieldError[];
}

export type TextCheck = (value: string) => boolean;

export function createReader(
  input: Input,
  fields: readonly string[],
  partial: boolean,
): Reader {
  const problems: FieldError[] = [];

  for (const field of Object.keys(input)) {
    if (!fields.includes(field)) {
      problems.push({ code: FieldErrorCodeEnum.UNKNOWN_FIELD, field });
    }
  }

  if (partial && Object.keys(input).length === 0) {
    problems.push({
      code: FieldErrorCodeEnum.REQUIRED,
      field: RequestFieldEnum.BODY,
    });
  }

  return { input, partial, problems };
}

export function finish(reader: Reader): void {
  if (reader.problems.length > 0) throw validationFailed(reader.problems);
}

function checkedText(
  reader: Reader,
  field: string,
  value: unknown,
  maximum: number,
  check?: TextCheck,
): string | undefined {
  const text = typeof value === 'string' ? value.trim() : null;

  if (text === null || text.length > maximum || (check && !check(text))) {
    reader.problems.push({ code: FieldErrorCodeEnum.INVALID, field });

    return undefined;
  }

  return text;
}

export function requiredText(
  reader: Reader,
  field: string,
  maximum: number,
  check?: TextCheck,
): string | undefined {
  const value = reader.input[field];

  const isBlank =
    value === undefined ||
    value === null ||
    (typeof value === 'string' && value.trim().length === 0);

  if (isBlank) {
    if (value !== undefined || !reader.partial) {
      reader.problems.push({ code: FieldErrorCodeEnum.REQUIRED, field });
    }

    return undefined;
  }

  return checkedText(reader, field, value, maximum, check);
}

export function optionalText(
  reader: Reader,
  field: string,
  maximum: number,
  check?: TextCheck,
): string | null | undefined {
  const value = reader.input[field];

  if (value === undefined) return reader.partial ? undefined : null;

  if (value === null || (typeof value === 'string' && value.trim() === '')) {
    return null;
  }

  return checkedText(reader, field, value, maximum, check);
}

export function optionalNumber(
  reader: Reader,
  field: string,
  isValid: (value: number) => boolean,
): number | null | undefined {
  const value = reader.input[field];

  if (value === undefined) return reader.partial ? undefined : null;

  if (value === null) return null;

  if (typeof value !== 'number' || !isValid(value)) {
    reader.problems.push({ code: FieldErrorCodeEnum.INVALID, field });

    return undefined;
  }

  return value;
}

export function defined<Value extends object>(value: Value): Partial<Value> {
  const result: Partial<Value> = {};

  for (const [key, entry] of Object.entries(value)) {
    if (entry !== undefined) Object.assign(result, { [key]: entry });
  }

  return result;
}
