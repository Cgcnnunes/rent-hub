import type { Page, Route } from '@playwright/test';

const EDITOR = 'editor';

export const PASSWORD = 'correct horse battery';
export const UNVERIFIED_PASSWORD = 'not verified yet';
export const GOOD_TOKEN = 'good-token';

const ACCEPTED_PATHS = [
  '/auth/register',
  '/auth/email-verification/resend',
  '/auth/password-reset/request',
];
const CONFIRM_PATHS = [
  '/auth/email-verification/confirm',
  '/auth/password-reset/confirm',
];
const AREAS = [
  'properties',
  'tenants',
  'contracts',
  'payments',
  'expenses',
  'maintenance',
  'documents',
  'notifications',
  'activity',
];

function access(level: string, overrides: Record<string, string> = {}) {
  return {
    ...Object.fromEntries(AREAS.map((area) => [area, level])),
    ...overrides,
  };
}

export interface Backend {
  accounts: {
    access: Record<string, string>;
    id: string;
    name: string | null;
    role: string;
  }[];
  // Forces the next requests to a path to fail with this status and code.
  failures: Record<string, { code: string; status: number }>;
  failPreferences: boolean;
  preferences: Record<string, string>;
  requests: { body: unknown; method: string; path: string }[];
  signedIn: boolean;
}

export function createBackend(): Backend {
  return {
    accounts: [
      { access: access(EDITOR), id: 'own', name: null, role: 'owner' },
      {
        access: access('viewer', { payments: 'no_access', tenants: EDITOR }),
        id: 'shared',
        name: 'Casas da Ana',
        role: 'member',
      },
    ],
    failures: {},
    failPreferences: false,
    preferences: {
      dateFormat: 'DD/MM/YYYY',
      locale: 'pt-PT',
      theme: 'ledger',
      timeZone: 'Europe/Lisbon',
    },
    requests: [],
    signedIn: true,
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

export async function mockApi(page: Page, backend: Backend): Promise<void> {
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    const method = request.method();
    const body: unknown = request.postDataJSON();

    backend.requests.push({ body, method, path });

    const forced = backend.failures[path];

    if (forced) return error(route, forced.status, forced.code);

    if (ACCEPTED_PATHS.includes(path)) {
      return route.fulfill({
        json: { data: { status: 'accepted' } },
        status: 202,
      });
    }

    if (CONFIRM_PATHS.includes(path)) {
      const { token } = body as { token: string };

      return token === GOOD_TOKEN
        ? route.fulfill({ status: 204 })
        : error(route, 400, 'CHALLENGE_INVALID');
    }

    if (path === '/auth/login') {
      const credentials = body as { password: string };

      if (credentials.password === UNVERIFIED_PASSWORD) {
        return error(route, 403, 'EMAIL_NOT_VERIFIED');
      }

      if (credentials.password !== PASSWORD) {
        return error(route, 401, 'INVALID_CREDENTIALS');
      }

      backend.signedIn = true;

      return route.fulfill({
        json: { data: { user: { email: 'ana@example.test', id: 'user-1' } } },
      });
    }

    if (!backend.signedIn) return error(route, 401, 'UNAUTHENTICATED');

    if (path === '/auth/logout') {
      backend.signedIn = false;

      return route.fulfill({ status: 204 });
    }

    if (path === '/auth/password-change') {
      const { currentPassword } = body as { currentPassword: string };

      if (currentPassword !== PASSWORD) {
        return error(route, 422, 'VALIDATION_FAILED', ['currentPassword']);
      }

      backend.signedIn = false;

      return route.fulfill({ status: 204 });
    }

    if (path === '/me') {
      return route.fulfill({
        json: {
          data: { accounts: [], email: 'ana@example.test', id: 'user-1' },
        },
      });
    }

    if (path === '/accounts') {
      return route.fulfill({
        json: { data: backend.accounts, page: { nextCursor: null } },
      });
    }

    if (path === '/me/preferences') {
      if (method === 'PATCH') {
        if (backend.failPreferences) {
          return error(route, 500, 'INTERNAL_ERROR');
        }

        Object.assign(backend.preferences, body);
      }

      return route.fulfill({ json: { data: backend.preferences } });
    }

    if (path === '/accounts/own/settings' && method === 'PATCH') {
      const { name } = body as { name: string };

      backend.accounts[0].name = name;

      return route.fulfill({ json: { data: { name } } });
    }

    return error(route, 404, 'NOT_FOUND');
  });
}
