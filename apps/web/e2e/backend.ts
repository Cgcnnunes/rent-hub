import type { Page, Route } from '@playwright/test';

const EDITOR = 'editor';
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
): Promise<void> {
  return route.fulfill({ json: { error: { code, message: code } }, status });
}

export async function mockApi(page: Page, backend: Backend): Promise<void> {
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    const method = request.method();
    const body: unknown = request.postDataJSON();

    backend.requests.push({ body, method, path });

    if (path === '/auth/login') {
      const credentials = body as { password: string };

      if (credentials.password !== 'correct horse battery') {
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
