import type {
  AccessLevel,
  AccountRole,
  AreaAccess,
  Invitation,
  Member,
} from '@rent-hub/contracts';
import { AccessLevelEnum, HttpMethodEnum } from '@rent-hub/contracts';

import { apiRequest, dataOf, isObject, parseAccess, parseNothing } from './api';
import type { ApiResult } from './api';

const OWNER_ROLE: AccountRole = 'owner';

const MEMBER_ROLE: AccountRole = 'member';

export const DEFAULT_INVITATION_LEVEL: AccessLevel = AccessLevelEnum.VIEWER;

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
    HttpMethodEnum.GET,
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
    HttpMethodEnum.PATCH,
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
    HttpMethodEnum.DELETE,
    `/accounts/${accountId}/members/${userId}`,
    parseNothing,
    {},
  );
}

export function listInvitations(
  accountId: string,
): Promise<ApiResult<Invitation[]>> {
  return apiRequest(
    HttpMethodEnum.GET,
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
    HttpMethodEnum.POST,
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
    HttpMethodEnum.POST,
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
    HttpMethodEnum.DELETE,
    `/accounts/${accountId}/invitations/${invitationId}`,
    parseNothing,
    {},
  );
}

export function acceptInvitation(token: string): Promise<ApiResult<string>> {
  return apiRequest(HttpMethodEnum.POST, '/invitations/accept', parseAccepted, {
    token,
  });
}
