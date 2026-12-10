import type { Page } from '@playwright/test';

import {
  answerWith,
  data,
  error,
  listPage,
  noContent,
  notFound,
  readRequest,
} from './mock-route';
import type { MockHandler, MockRequest } from './mock-route';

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
const DASHBOARD_PATH = /^\/accounts\/[^/]+\/dashboard$/;

// A dashboard with every section readable and nothing in it.
export function emptyDashboard(): Record<string, unknown> {
  return {
    activity: [],
    currency: 'EUR',
    dates: [],
    forecast: {
      entries: [],
      estimatedTotal: 0,
      from: '2026-12-08',
      incomplete: false,
      recordedTotal: 0,
      to: '2027-03-07',
      total: 0,
      unscheduled: [],
    },
    maintenance: [],
    overdue: [],
    overdueTotal: 0,
    properties: [],
    today: '2026-12-08',
  };
}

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

/** The account of the signed-in user, joined as a member with this access. */
export function memberAccount(memberAccess: Record<string, string>) {
  return { access: memberAccess, id: 'own', name: null, role: 'member' };
}

export interface Backend {
  // The answer to the dashboard request.
  dashboard: Record<string, unknown>;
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
    dashboard: emptyDashboard(),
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
      notifyOverdueRent: true,
      notifyRenewalReminders: true,
      theme: 'ledger',
      timeZone: 'Europe/Lisbon',
    },
    requests: [],
    signedIn: true,
  };
}

export { error };

type Handler = MockHandler<Backend>;

const ACCOUNT_COLLECTION_PATH =
  /^\/accounts\/([^/]+)\/(members|invitations)(?:\/([^/]+))?(?:\/(resend))?$/;

const EMPTY_EXPENSE_TOTALS = {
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
};

const forcedFailure: Handler = (backend, { path, route }) => {
  const forced = backend.failures[path];

  return forced ? error(route, forced.status, forced.code) : null;
};

const acceptedRequest: Handler = (_, { path, route }) =>
  ACCEPTED_PATHS.includes(path)
    ? route.fulfill({ json: { data: { status: 'accepted' } }, status: 202 })
    : null;

const confirmation: Handler = (_, { body, path, route }) => {
  if (!CONFIRM_PATHS.includes(path)) return null;

  return body.token === GOOD_TOKEN
    ? noContent(route)
    : error(route, 400, 'CHALLENGE_INVALID');
};

const signIn: Handler = (backend, { body, path, route }) => {
  if (path !== '/auth/login') return null;

  if (body.password === UNVERIFIED_PASSWORD) {
    return error(route, 403, 'EMAIL_NOT_VERIFIED');
  }

  if (body.password !== PASSWORD) {
    return error(route, 401, 'INVALID_CREDENTIALS');
  }

  backend.signedIn = true;

  return data(route, { user: { email: USER_EMAIL, id: USER_ID } });
};

const signedInOnly: Handler = (backend, { route }) =>
  backend.signedIn ? null : error(route, 401, 'UNAUTHENTICATED');

const signOut: Handler = (backend, { path, route }) => {
  if (path !== '/auth/logout') return null;

  backend.signedIn = false;

  return noContent(route);
};

const passwordChange: Handler = (backend, { body, path, route }) => {
  if (path !== '/auth/password-change') return null;

  if (body.currentPassword !== PASSWORD) {
    return error(route, 422, 'VALIDATION_FAILED', ['currentPassword']);
  }

  backend.signedIn = false;

  return noContent(route);
};

const profile: Handler = (_, { path, route }) =>
  path === '/me'
    ? data(route, { accounts: [], email: USER_EMAIL, id: USER_ID })
    : null;

const accountList: Handler = (backend, { path, route }) =>
  path === '/accounts' ? listPage(route, backend.accounts) : null;

const preferences: Handler = (backend, { body, method, path, route }) => {
  if (path !== '/me/preferences') return null;

  if (method === 'PATCH' && backend.failPreferences) {
    return error(route, 500, 'INTERNAL_ERROR');
  }

  if (method === 'PATCH') Object.assign(backend.preferences, body);

  return data(route, backend.preferences);
};

const invitationAcceptance: Handler = (backend, { body, path, route }) => {
  if (path !== '/invitations/accept') return null;

  if (body.token === OTHER_ADDRESS_TOKEN) {
    return error(route, 403, 'INVITATION_EMAIL_MISMATCH');
  }

  if (body.token !== GOOD_TOKEN) return error(route, 400, 'CHALLENGE_INVALID');

  backend.accounts.push({
    access: access('viewer'),
    id: 'invited',
    name: 'Casas do Rui',
    role: 'member',
  });

  return data(route, { accountId: 'invited' });
};

interface AccountCollection {
  accountId: string;
  action: string | undefined;
  collection: string;
  itemId: string | undefined;
}

function accountCollection(path: string): AccountCollection | null {
  const [, accountId, collection, itemId, action] =
    ACCOUNT_COLLECTION_PATH.exec(path) ?? [];

  return accountId && collection
    ? { accountId, action, collection, itemId }
    : null;
}

// In an account the user does not own, the user may only leave.
function sharedAccount(
  backend: Backend,
  { method, route }: MockRequest,
  { accountId, collection, itemId }: AccountCollection,
): Promise<void> {
  if (collection === 'members' && itemId === USER_ID && method === 'DELETE') {
    backend.accounts = backend.accounts.filter(
      (account) => account.id !== accountId,
    );

    return noContent(route);
  }

  return error(route, 403, 'FORBIDDEN');
}

function members(
  backend: Backend,
  { body, method, route }: MockRequest,
  itemId: string | undefined,
): Promise<void> {
  if (!itemId) return listPage(route, backend.members);

  const member = backend.members.find((entry) => entry.userId === itemId);

  if (!member) return notFound(route);

  if (member.role === 'owner') return error(route, 409, 'OWNER_CANNOT_CHANGE');

  if (method === 'DELETE') {
    backend.members = backend.members.filter((entry) => entry !== member);

    return noContent(route);
  }

  Object.assign(member.access, body.access);

  return data(route, member);
}

function invite(backend: Backend, { body, route }: MockRequest): Promise<void> {
  const email = String(body.email);

  if (email === USER_EMAIL) {
    return error(route, 422, 'VALIDATION_FAILED', ['email']);
  }

  if (backend.members.some((entry) => entry.email === email)) {
    return error(route, 409, 'ALREADY_MEMBER');
  }

  if (
    backend.invitations.some((entry) => entry.email === email && !entry.expired)
  ) {
    return error(route, 409, 'INVITATION_PENDING');
  }

  const created = {
    access: { ...access('viewer'), ...(body.access as Record<string, string>) },
    createdAt: '2026-12-08T12:00:00.000Z',
    email,
    expired: false,
    expiresAt: EXPIRES_AT,
    id: `inv-${backend.requests.length}`,
  };

  backend.invitations = [
    created,
    ...backend.invitations.filter((entry) => entry.email !== email),
  ];

  return data(route, created, 201);
}

function invitations(
  backend: Backend,
  request: MockRequest,
  { action, itemId }: AccountCollection,
): Promise<void> {
  const { method, route } = request;

  if (!itemId && method === 'GET') return listPage(route, backend.invitations);

  if (!itemId) return invite(backend, request);

  const invitation = backend.invitations.find((entry) => entry.id === itemId);

  if (!invitation) return notFound(route);

  if (action === 'resend') {
    invitation.expired = false;
    invitation.expiresAt = EXPIRES_AT;

    return data(route, invitation);
  }

  backend.invitations = backend.invitations.filter(
    (entry) => entry !== invitation,
  );

  return noContent(route);
}

const membersAndInvitations: Handler = (backend, request) => {
  const target = accountCollection(request.path);

  if (target === null) return null;

  if (target.accountId !== 'own')
    return sharedAccount(backend, request, target);

  return target.collection === 'members'
    ? members(backend, request, target.itemId)
    : invitations(backend, request, target);
};

const accountSettings: Handler = (backend, { body, method, path, route }) => {
  if (path !== '/accounts/own/settings' || method !== 'PATCH') return null;

  backend.accounts[0].name = String(body.name);

  return data(route, { name: body.name });
};

// Record pages list documents, expenses and maintenance; without their mocks there are none.
const emptyRecords: Handler = (_, { method, path, route }) => {
  if (method !== 'GET') return null;

  if (DOCUMENT_STATUS_PATH.test(path)) {
    return data(route, {
      documentCount: 0,
      uploadsAvailable: false,
      usedBytes: 0,
    });
  }

  if (DOCUMENT_LIST_PATH.test(path) || MAINTENANCE_LIST_PATH.test(path)) {
    return listPage(route, []);
  }

  return EXPENSE_LIST_PATH.test(path)
    ? listPage(route, [], { totals: EMPTY_EXPENSE_TOTALS })
    : null;
};

const dashboard: Handler = (backend, { method, path, route }) =>
  method === 'GET' && DASHBOARD_PATH.test(path)
    ? data(route, backend.dashboard)
    : null;

const API_HANDLERS: readonly Handler[] = [
  forcedFailure,
  acceptedRequest,
  confirmation,
  signIn,
  signedInOnly,
  signOut,
  passwordChange,
  profile,
  accountList,
  preferences,
  invitationAcceptance,
  membersAndInvitations,
  accountSettings,
  emptyRecords,
  dashboard,
];

export async function mockApi(page: Page, backend: Backend): Promise<void> {
  await page.route('**/api/v1/**', (route) => {
    const request = readRequest(route);

    backend.requests.push({
      body: request.rawBody,
      method: request.method,
      path: request.path,
    });

    return answerWith(backend, request, API_HANDLERS, () => notFound(route));
  });
}
