import { API_BASE_PATH, IDENTIFIER_PATTERN } from '@rent-hub/contracts';

import { malformedRequest } from './errors.ts';

// The path every route of one account starts with.
export const ACCOUNT_PATH = `${API_BASE_PATH}/accounts/:accountId`;

const SEGMENT_SEPARATOR = '/';

const PARAMETER_PREFIX = ':';

export type PathParameters = Record<string, string>;

export function matchPath(
  pattern: string,
  pathname: string,
): PathParameters | null {
  const expected = pattern.split(SEGMENT_SEPARATOR);

  const actual = pathname.split(SEGMENT_SEPARATOR);

  if (expected.length !== actual.length) return null;

  const parameters: PathParameters = {};

  for (const [index, segment] of expected.entries()) {
    if (!segment.startsWith(PARAMETER_PREFIX)) {
      if (segment !== actual[index]) return null;

      continue;
    }

    parameters[segment.slice(PARAMETER_PREFIX.length)] = actual[index];
  }

  for (const value of Object.values(parameters)) {
    if (!IDENTIFIER_PATTERN.test(value)) throw malformedRequest();
  }

  return parameters;
}
