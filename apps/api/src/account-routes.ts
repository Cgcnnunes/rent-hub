import type {
  AccountAccessResponse,
  AccountListResponse,
  AccountSettingsResponse,
  FieldError,
  InvitationAcceptedResponse,
  InvitationListResponse,
  InvitationResponse,
  MemberListResponse,
  MemberResponse,
} from '@rent-hub/contracts';

import { AccountError } from './application/accounts/account-service.ts';
import type { AccountService } from './application/accounts/account-service.ts';
import { EMAIL_MAXIMUM_LENGTH } from './application/auth/auth-policy.ts';
import type { RequireUser } from './auth-routes.ts';
import { isAccessLevel, isArea } from './domain/access.ts';
import { ACCOUNT_NAME_MAXIMUM_LENGTH } from './domain/preferences.ts';
import type { AreaAccess } from './domain/access.ts';
import {
  ApiError,
  apiNotFound,
  challengeInvalid,
  conflict,
  forbidden,
  invitationEmailMismatch,
  rateLimited,
  validationFailed,
} from './errors.ts';
import { API_BASE_PATH } from './handler.ts';
import type { Route } from './handler.ts';
import {
  CREATED_STATUS,
  DELETE_METHOD,
  GET_METHOD,
  PATCH_METHOD,
  POST_METHOD,
} from './http.ts';
import {
  INVALID_CODE,
  REQUIRED_CODE,
  UNKNOWN_FIELD_CODE,
  isObject,
  readFields,
  readJsonObject,
} from './request-body.ts';
import { createUserRoutes, json, noContent } from './user-routes.ts';
import type { RouteDefinition } from './user-routes.ts';

const ACCOUNTS_PATH = `${API_BASE_PATH}/accounts`;

const ACCOUNT_PATH = `${ACCOUNTS_PATH}/:accountId`;

const ACCESS_PATH = `${ACCOUNT_PATH}/access`;

const SETTINGS_PATH = `${ACCOUNT_PATH}/settings`;

const MEMBERS_PATH = `${ACCOUNT_PATH}/members`;

const MEMBER_PATH = `${MEMBERS_PATH}/:userId`;

const INVITATIONS_PATH = `${ACCOUNT_PATH}/invitations`;

const INVITATION_PATH = `${INVITATIONS_PATH}/:invitationId`;

const INVITATION_RESEND_PATH = `${INVITATION_PATH}/resend`;

const INVITATION_ACCEPT_PATH = `${API_BASE_PATH}/invitations/accept`;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

const EMAIL_FIELD = 'email';

const ACCESS_FIELD = 'access';

const NAME_FIELD = 'name';

const FIELD_SEPARATOR = '.';

const LAST_PAGE = { nextCursor: null };

export function accountApiError(error: unknown): ApiError | null {
  if (!(error instanceof AccountError)) return null;

  switch (error.reason) {
    case 'already_member':
      return conflict(
        'ALREADY_MEMBER',
        'This person is already a member of the account.',
      );
    case 'challenge_invalid':
      return challengeInvalid();
    case 'email_mismatch':
      return invitationEmailMismatch();
    case 'forbidden':
      return forbidden();
    case 'invitation_pending':
      return conflict(
        'INVITATION_PENDING',
        'An invitation for this address is already pending.',
      );
    case 'limited':
      return rateLimited(error.retryAfterSeconds);
    case 'not_found':
      return apiNotFound();
    case 'owner_fixed':
      return conflict(
        'OWNER_CANNOT_CHANGE',
        'The account owner cannot be removed or have reduced access.',
      );
    case 'self_invitation':
      return validationFailed([{ code: INVALID_CODE, field: EMAIL_FIELD }]);
  }
}

function parseAccess(
  value: unknown,
  required: boolean,
  problems: FieldError[],
): Partial<AreaAccess> {
  const access: Partial<AreaAccess> = {};

  if (value === undefined) {
    if (required) problems.push({ code: REQUIRED_CODE, field: ACCESS_FIELD });

    return access;
  }

  if (!isObject(value) || (required && Object.keys(value).length === 0)) {
    problems.push({ code: INVALID_CODE, field: ACCESS_FIELD });

    return access;
  }

  for (const [area, level] of Object.entries(value)) {
    const field = `${ACCESS_FIELD}${FIELD_SEPARATOR}${area}`;

    if (!isArea(area)) problems.push({ code: UNKNOWN_FIELD_CODE, field });
    else if (!isAccessLevel(level))
      problems.push({ code: INVALID_CODE, field });
    else access[area] = level;
  }

  return access;
}

function rejectUnknownFields(
  body: Record<string, unknown>,
  allowed: string[],
  problems: FieldError[],
): void {
  for (const field of Object.keys(body)) {
    if (!allowed.includes(field)) {
      problems.push({ code: UNKNOWN_FIELD_CODE, field });
    }
  }
}

export function createAccountRoutes(
  accounts: AccountService,
  requireUser: RequireUser,
  appOrigin: string,
): Route {
  const routes: RouteDefinition[] = [
    {
      async handle({ user }) {
        const body: AccountListResponse = {
          data: await accounts.listAccounts(user),
          page: LAST_PAGE,
        };

        return json(body);
      },
      method: GET_METHOD,
      pattern: ACCOUNTS_PATH,
    },
    {
      async handle({ parameters, user }) {
        const body: AccountAccessResponse = {
          data: await accounts.getAccess(user, parameters.accountId),
        };

        return json(body);
      },
      method: GET_METHOD,
      pattern: ACCESS_PATH,
    },
    {
      async handle({ parameters, user }) {
        const body: AccountSettingsResponse = {
          data: await accounts.getSettings(user, parameters.accountId),
        };

        return json(body);
      },
      method: GET_METHOD,
      pattern: SETTINGS_PATH,
    },
    {
      async handle({ parameters, request, user }) {
        const input = await readJsonObject(request);

        const problems: FieldError[] = [];

        rejectUnknownFields(input, [NAME_FIELD], problems);

        const rawName = input[NAME_FIELD];

        const name = typeof rawName === 'string' ? rawName.trim() : '';

        if (rawName === undefined) {
          problems.push({ code: REQUIRED_CODE, field: NAME_FIELD });
        } else if (
          name.length === 0 ||
          [...name].length > ACCOUNT_NAME_MAXIMUM_LENGTH
        ) {
          problems.push({ code: INVALID_CODE, field: NAME_FIELD });
        }

        if (problems.length > 0) throw validationFailed(problems);

        const body: AccountSettingsResponse = {
          data: await accounts.updateSettings(user, parameters.accountId, name),
        };

        return json(body);
      },
      method: PATCH_METHOD,
      pattern: SETTINGS_PATH,
    },
    {
      async handle({ parameters, user }) {
        const body: MemberListResponse = {
          data: await accounts.listMembers(user, parameters.accountId),
          page: LAST_PAGE,
        };

        return json(body);
      },
      method: GET_METHOD,
      pattern: MEMBERS_PATH,
    },
    {
      async handle({ parameters, request, user }) {
        const input = await readJsonObject(request);

        const problems: FieldError[] = [];

        rejectUnknownFields(input, [ACCESS_FIELD], problems);

        const access = parseAccess(input[ACCESS_FIELD], true, problems);

        if (problems.length > 0) throw validationFailed(problems);

        const body: MemberResponse = {
          data: await accounts.updateMemberAccess(
            user,
            parameters.accountId,
            parameters.userId,
            access,
          ),
        };

        return json(body);
      },
      method: PATCH_METHOD,
      pattern: MEMBER_PATH,
    },
    {
      async handle({ parameters, user }) {
        await accounts.removeMember(
          user,
          parameters.accountId,
          parameters.userId,
        );

        return noContent();
      },
      method: DELETE_METHOD,
      pattern: MEMBER_PATH,
    },
    {
      async handle({ parameters, user }) {
        const body: InvitationListResponse = {
          data: await accounts.listInvitations(user, parameters.accountId),
          page: LAST_PAGE,
        };

        return json(body);
      },
      method: GET_METHOD,
      pattern: INVITATIONS_PATH,
    },
    {
      async handle({ parameters, request, user }) {
        const input = await readJsonObject(request);

        const problems: FieldError[] = [];

        rejectUnknownFields(input, [ACCESS_FIELD, EMAIL_FIELD], problems);

        const access = parseAccess(input[ACCESS_FIELD], false, problems);

        const rawEmail = input[EMAIL_FIELD];

        const email =
          typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';

        if (email.length === 0) {
          problems.push({ code: REQUIRED_CODE, field: EMAIL_FIELD });
        } else if (
          email.length > EMAIL_MAXIMUM_LENGTH ||
          !EMAIL_PATTERN.test(email)
        ) {
          problems.push({ code: INVALID_CODE, field: EMAIL_FIELD });
        }

        if (problems.length > 0) throw validationFailed(problems);

        const body: InvitationResponse = {
          data: await accounts.invite(
            user,
            parameters.accountId,
            email,
            access,
          ),
        };

        return json(body, CREATED_STATUS);
      },
      method: POST_METHOD,
      pattern: INVITATIONS_PATH,
    },
    {
      async handle({ parameters, user }) {
        const body: InvitationResponse = {
          data: await accounts.resendInvitation(
            user,
            parameters.accountId,
            parameters.invitationId,
          ),
        };

        return json(body);
      },
      method: POST_METHOD,
      pattern: INVITATION_RESEND_PATH,
    },
    {
      async handle({ parameters, user }) {
        await accounts.revokeInvitation(
          user,
          parameters.accountId,
          parameters.invitationId,
        );

        return noContent();
      },
      method: DELETE_METHOD,
      pattern: INVITATION_PATH,
    },
    {
      async handle({ context, request, user }) {
        const fields = await readFields(request, {
          token: (value) => (TOKEN_PATTERN.test(value) ? null : INVALID_CODE),
        });

        const body: InvitationAcceptedResponse = {
          data: await accounts.acceptInvitation(
            user,
            fields.token,
            context.clientAddress,
          ),
        };

        return json(body);
      },
      method: POST_METHOD,
      pattern: INVITATION_ACCEPT_PATH,
    },
  ];

  return createUserRoutes(routes, requireUser, appOrigin, accountApiError);
}
