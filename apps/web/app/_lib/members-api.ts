import type {
  AccessLevel,
  AccountRole,
  AreaAccess,
  Invitation,
  Member,
} from '@rent-hub/contracts';

import { apiRequest, dataOf, isObject, parseAccess, parseNothing } from './api';
import type { ApiResult } from './api';

const GET_METHOD = 'GET';

const POST_METHOD = 'POST';

const PATCH_METHOD = 'PATCH';

const DELETE_METHOD = 'DELETE';

const OWNER_ROLE: AccountRole = 'owner';

const MEMBER_ROLE: AccountRole = 'member';

export const ALREADY_MEMBER_CODE = 'ALREADY_MEMBER';

export const INVITATION_PENDING_CODE = 'INVITATION_PENDING';

export const OWNER_CANNOT_CHANGE_CODE = 'OWNER_CANNOT_CHANGE';

export const INVITATION_EMAIL_MISMATCH_CODE = 'INVITATION_EMAIL_MISMATCH';

export const EMAIL_FIELD = 'email';

export const DEFAULT_INVITATION_LEVEL: AccessLevel = 'viewer';

function roleOf(value: unknown): AccountRole | null {
  if (value === OWNER_ROLE) return OWNER_ROLE;

  return value === MEMBER_ROLE ? MEMBER_ROLE : null;
}

function memberOf(value: unknown): Member | null {
  if (!isObject(value)) return null;

  const access = parseAccess(value.access);

  const role = roleOf(value.role);

  const { email, joinedAt, userId } = value;

  if (
    !access ||
    (email !== null && typeof email !== 'string') ||
    typeof joinedAt !== 'string' ||
    !role ||
    typeof userId !== 'string'
  ) {
    return null;
  }

  return { access, email, joinedAt, role, userId };
}

function invitationOf(value: unknown): Invitation | null {
  if (!isObject(value)) return null;

  const access = parseAccess(value.access);

  const { createdAt, email, expired, expiresAt, id } = value;

  if (
    !access ||
    typeof createdAt !== 'string' ||
    typeof email !== 'string' ||
    typeof expired !== 'boolean' ||
    typeof expiresAt !== 'string' ||
    typeof id !== 'string'
  ) {
    return null;
  }

  return { access, createdAt, email, expired, expiresAt, id };
}

function listOf<Item>(
  parse: (value: unknown) => Item | null,
): (value: unknown) => Item[] | null {
  return (value) => {
    const data = dataOf(value);

    if (!Array.isArray(data)) return null;

    const items: Item[] = [];

    for (const entry of data) {
      const item = parse(entry);

      if (!item) return null;

      items.push(item);
    }

    return items;
  };
}

function parseMember(value: unknown): Member | null {
  return memberOf(dataOf(value));
}

function parseInvitation(value: unknown): Invitation | null {
  return invitationOf(dataOf(value));
}

function parseAccepted(value: unknown): string | null {
  const data = dataOf(value);

  return isObject(data) && typeof data.accountId === 'string'
    ? data.accountId
    : null;
}

export function listMembers(accountId: string): Promise<ApiResult<Member[]>> {
  return apiRequest(
    GET_METHOD,
    `/accounts/${accountId}/members`,
    listOf(memberOf),
  );
}

export function changeAccess(
  accountId: string,
  userId: string,
  access: AreaAccess,
): Promise<ApiResult<Member>> {
  return apiRequest(
    PATCH_METHOD,
    `/accounts/${accountId}/members/${userId}`,
    parseMember,
    { access },
  );
}

export function removeMember(
  accountId: string,
  userId: string,
): Promise<ApiResult<true>> {
  return apiRequest(
    DELETE_METHOD,
    `/accounts/${accountId}/members/${userId}`,
    parseNothing,
    {},
  );
}

export function listInvitations(
  accountId: string,
): Promise<ApiResult<Invitation[]>> {
  return apiRequest(
    GET_METHOD,
    `/accounts/${accountId}/invitations`,
    listOf(invitationOf),
  );
}

export function invite(
  accountId: string,
  email: string,
  access: AreaAccess,
): Promise<ApiResult<Invitation>> {
  return apiRequest(
    POST_METHOD,
    `/accounts/${accountId}/invitations`,
    parseInvitation,
    { access, email },
  );
}

export function resendInvitation(
  accountId: string,
  invitationId: string,
): Promise<ApiResult<Invitation>> {
  return apiRequest(
    POST_METHOD,
    `/accounts/${accountId}/invitations/${invitationId}/resend`,
    parseInvitation,
    {},
  );
}

export function revokeInvitation(
  accountId: string,
  invitationId: string,
): Promise<ApiResult<true>> {
  return apiRequest(
    DELETE_METHOD,
    `/accounts/${accountId}/invitations/${invitationId}`,
    parseNothing,
    {},
  );
}

export function acceptInvitation(token: string): Promise<ApiResult<string>> {
  return apiRequest(POST_METHOD, '/invitations/accept', parseAccepted, {
    token,
  });
}
