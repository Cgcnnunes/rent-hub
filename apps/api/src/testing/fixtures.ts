import { AREAS, SecondsPerEnum } from '@rent-hub/contracts';

import { RECOVERY_DAYS } from '../domain/index.ts';

/** Values the API tests share, so each scenario reads the same data. */

export const TEST_PASSWORD = 'correct horse battery';

export const TEST_APP_ORIGIN = 'https://app.rent-hub.test';

export const TEST_BASE_URL = 'http://localhost/api/v1';

/** An address from the documentation range (RFC 5737). */
export const CLIENT_ADDRESS = '203.0.113.10';

/** Monthly rent, in cents. */
export const RENT = 50_000;

/** Rent after a change, in cents. */
export const NEW_RENT = 55_000;

/** Monthly expected rent of early 2026; the harness clock starts on 2026-03-01, when March is due. */
export const RENT_PERIODS = {
  JANUARY: {
    amount: RENT,
    dueDate: '2026-01-08',
    periodEnd: '2026-01-31',
    periodStart: '2026-01-01',
  },
  FEBRUARY: {
    amount: RENT,
    dueDate: '2026-02-08',
    periodEnd: '2026-02-28',
    periodStart: '2026-02-01',
  },
  MARCH: {
    amount: RENT,
    dueDate: '2026-03-01',
    periodEnd: '2026-03-31',
    periodStart: '2026-03-01',
  },
};

/** Security deposit, in cents. */
export const DEPOSIT = 100_000;

export const RENT_REQUEST_KEY = 'request-key-0000-0001';

export const EXPENSE_REQUEST_KEY = 'expense-key-0000001';

export const RECOVERY_SECONDS = RECOVERY_DAYS * SecondsPerEnum.DAY;

/** Time a test against a local D1 database may take, in milliseconds. */
export const LOCAL_D1_TIMEOUT = 30_000;

// The body of the error answer for an unknown path, which names the request.
export function notFoundBody(response: {
  headers: { get(name: string): string | null };
}): unknown {
  return {
    error: {
      code: 'NOT_FOUND',
      message: 'Resource not found.',
      requestId: response.headers.get('x-request-id'),
    },
  };
}

/** The house most tests create first. */
export const TEST_HOUSE = {
  address: 'Rua das Flores',
  locality: 'Lisboa',
  name: 'Casa Alfama',
  postalCode: '1100-123',
};

/** The tenant most tests create first. */
export const TEST_TENANT = { name: 'Ana Silva' };

/** Viewer access to the areas given and no access to any other; an invitation grants viewer to unnamed areas. */
export function viewerOnly(...areas: string[]): Record<string, string> {
  return Object.fromEntries(
    AREAS.map((area) => [area, areas.includes(area) ? 'viewer' : 'no_access']),
  );
}
