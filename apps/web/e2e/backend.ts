import type { Page, Route } from '@playwright/test';

const EDITOR = 'editor';

export const PASSWORD = 'correct horse battery';
export const UNVERIFIED_PASSWORD = 'not verified yet';
export const GOOD_TOKEN = 'good-token';
export const OTHER_ADDRESS_TOKEN = 'other-address-token';
export const USER_ID = 'user-1';
export const USER_EMAIL = 'ana@example.test';
export const MEMBER_EMAIL = 'rui@example.test';
export const EXPIRES_AT = '2026-12-20T12:00:00.000Z';

const DOCUMENT_LIST_PATH = /^\/accounts\/[^/]+\/documents$/;
const DOCUMENT_STATUS_PATH = /^\/accounts\/[^/]+\/documents\/status$/;
const EXPENSE_LIST_PATH = /^\/accounts\/[^/]+\/expenses$/;
const MAINTENANCE_LIST_PATH = /^\/accounts\/[^/]+\/maintenance$/;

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

export function access(level: string, overrides: Record<string, string> = {}) {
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
  invitations: {
    access: Record<string, string>;
    createdAt: string;
    email: string;
    expired: boolean;
    expiresAt: string;
    id: string;
  }[];
  members: {
    access: Record<string, string>;
    email: string;
    joinedAt: string;
    role: string;
    userId: string;
  }[];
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
    invitations: [
      {
        access: access('viewer'),
        createdAt: '2026-11-01T12:00:00.000Z',
        email: 'old@example.test',
        expired: true,
        expiresAt: '2026-11-08T12:00:00.000Z',
        id: 'inv-old',
      },
    ],
    members: [
      {
        access: access(EDITOR),
        email: USER_EMAIL,
        joinedAt: '2026-01-01T12:00:00.000Z',
        role: 'owner',
        userId: USER_ID,
      },
      {
        access: access('viewer', { payments: 'no_access', tenants: EDITOR }),
        email: MEMBER_EMAIL,
        joinedAt: '2026-02-01T12:00:00.000Z',
        role: 'member',
        userId: 'user-2',
      },
    ],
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

    if (path === '/invitations/accept') {
      const { token } = body as { token: string };

      if (token === OTHER_ADDRESS_TOKEN) {
        return error(route, 403, 'INVITATION_EMAIL_MISMATCH');
      }

      if (token !== GOOD_TOKEN) return error(route, 400, 'CHALLENGE_INVALID');

      backend.accounts.push({
        access: access('viewer'),
        id: 'invited',
        name: 'Casas do Rui',
        role: 'member',
      });

      return route.fulfill({ json: { data: { accountId: 'invited' } } });
    }

    const [, accountId, collection, itemId, action] =
      /^\/accounts\/([^/]+)\/(members|invitations)(?:\/([^/]+))?(?:\/(resend))?$/.exec(
        path,
      ) ?? [];

    if (collection && accountId !== 'own') {
      if (
        collection === 'members' &&
        itemId === USER_ID &&
        method === 'DELETE'
      ) {
        backend.accounts = backend.accounts.filter(
          (account) => account.id !== accountId,
        );

        return route.fulfill({ status: 204 });
      }

      return error(route, 403, 'FORBIDDEN');
    }

    if (collection === 'members') {
      const member = backend.members.find((entry) => entry.userId === itemId);

      if (!itemId) {
        return route.fulfill({
          json: { data: backend.members, page: { nextCursor: null } },
        });
      }

      if (!member) return error(route, 404, 'NOT_FOUND');

      if (member.role === 'owner') {
        return error(route, 409, 'OWNER_CANNOT_CHANGE');
      }

      if (method === 'DELETE') {
        backend.members = backend.members.filter((entry) => entry !== member);

        return route.fulfill({ status: 204 });
      }

      Object.assign(
        member.access,
        (body as { access: Record<string, string> }).access,
      );

      return route.fulfill({ json: { data: member } });
    }

    if (collection === 'invitations') {
      const invitation = backend.invitations.find(
        (entry) => entry.id === itemId,
      );

      if (!itemId && method === 'GET') {
        return route.fulfill({
          json: { data: backend.invitations, page: { nextCursor: null } },
        });
      }

      if (!itemId) {
        const request = body as {
          access: Record<string, string>;
          email: string;
        };

        if (request.email === USER_EMAIL) {
          return error(route, 422, 'VALIDATION_FAILED', ['email']);
        }

        if (backend.members.some((entry) => entry.email === request.email)) {
          return error(route, 409, 'ALREADY_MEMBER');
        }

        if (
          backend.invitations.some(
            (entry) => entry.email === request.email && !entry.expired,
          )
        ) {
          return error(route, 409, 'INVITATION_PENDING');
        }

        const created = {
          access: { ...access('viewer'), ...request.access },
          createdAt: '2026-12-08T12:00:00.000Z',
          email: request.email,
          expired: false,
          expiresAt: EXPIRES_AT,
          id: `inv-${backend.requests.length}`,
        };

        backend.invitations = [
          created,
          ...backend.invitations.filter(
            (entry) => entry.email !== request.email,
          ),
        ];

        return route.fulfill({ json: { data: created }, status: 201 });
      }

      if (!invitation) return error(route, 404, 'NOT_FOUND');

      if (action === 'resend') {
        invitation.expired = false;
        invitation.expiresAt = EXPIRES_AT;

        return route.fulfill({ json: { data: invitation } });
      }

      backend.invitations = backend.invitations.filter(
        (entry) => entry !== invitation,
      );

      return route.fulfill({ status: 204 });
    }

    if (path === '/accounts/own/settings' && method === 'PATCH') {
      const { name } = body as { name: string };

      backend.accounts[0].name = name;

      return route.fulfill({ json: { data: { name } } });
    }

    // Record pages show a documents panel; without the documents mock there
    // are none, and none can be saved.
    if (method === 'GET' && DOCUMENT_STATUS_PATH.test(path)) {
      return route.fulfill({
        json: {
          data: { documentCount: 0, uploadsAvailable: false, usedBytes: 0 },
        },
      });
    }

    if (method === 'GET' && DOCUMENT_LIST_PATH.test(path)) {
      return route.fulfill({
        json: { data: [], page: { nextCursor: null } },
      });
    }

    // The property page and the document pages list maintenance records;
    // without the maintenance mock there are none.
    if (method === 'GET' && MAINTENANCE_LIST_PATH.test(path)) {
      return route.fulfill({
        json: { data: [], page: { nextCursor: null } },
      });
    }

    // The property page and the document pages list expenses; without the
    // expenses mock there are none.
    if (method === 'GET' && EXPENSE_LIST_PATH.test(path)) {
      return route.fulfill({
        json: {
          data: [],
          page: { nextCursor: null },
          totals: {
            amount: 0,
            byCategory: {
              condominium: 0,
              insurance: 0,
              maintenance: 0,
              other: 0,
              taxes: 0,
              utilities: 0,
            },
            count: 0,
          },
        },
      });
    }

    return error(route, 404, 'NOT_FOUND');
  });
}
