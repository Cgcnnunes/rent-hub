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
import {
  API_BASE_PATH,
  ErrorCodeEnum,
  FieldErrorCodeEnum,
  HttpMethodEnum,
  HttpStatusEnum,
  RequestFieldEnum,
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
import type { Route } from './handler.ts';
import { isObject, readFields, readJsonObject } from './request-body.ts';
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

const FIELD_SEPARATOR = '.';

const LAST_PAGE = { nextCursor: null };

export function accountApiError(error: unknown): ApiError | null {
  if (!(error instanceof AccountError)) return null;

  switch (error.reason) {
    case 'already_member':
      return conflict(
        ErrorCodeEnum.ALREADY_MEMBER,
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
        ErrorCodeEnum.INVITATION_PENDING,
        'An invitation for this address is already pending.',
      );
    case 'limited':
      return rateLimited(error.retryAfterSeconds);
    case 'not_found':
      return apiNotFound();
    case 'owner_fixed':
      return conflict(
        ErrorCodeEnum.OWNER_CANNOT_CHANGE,
        'The account owner cannot be removed or have reduced access.',
      );
    case 'self_invitation':
      return validationFailed([
        { code: FieldErrorCodeEnum.INVALID, field: RequestFieldEnum.EMAIL },
      ]);
  }
}

function parseAccess(
  value: unknown,
  required: boolean,
  problems: FieldError[],
): Partial<AreaAccess> {
  const access: Partial<AreaAccess> = {};

  if (value === undefined) {
    if (required)
      problems.push({
        code: FieldErrorCodeEnum.REQUIRED,
        field: RequestFieldEnum.ACCESS,
      });

    return access;
  }

  if (!isObject(value) || (required && Object.keys(value).length === 0)) {
    problems.push({
      code: FieldErrorCodeEnum.INVALID,
      field: RequestFieldEnum.ACCESS,
    });

    return access;
  }

  for (const [area, level] of Object.entries(value)) {
    const field = `${RequestFieldEnum.ACCESS}${FIELD_SEPARATOR}${area}`;

    if (!isArea(area))
      problems.push({ code: FieldErrorCodeEnum.UNKNOWN_FIELD, field });
    else if (!isAccessLevel(level))
      problems.push({ code: FieldErrorCodeEnum.INVALID, field });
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
      problems.push({ code: FieldErrorCodeEnum.UNKNOWN_FIELD, field });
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
      method: HttpMethodEnum.GET,
      pattern: ACCOUNTS_PATH,
    },
    {
      async handle({ parameters, user }) {
        const body: AccountAccessResponse = {
          data: await accounts.getAccess(user, parameters.accountId),
        };

        return json(body);
      },
      method: HttpMethodEnum.GET,
      pattern: ACCESS_PATH,
    },
    {
      async handle({ parameters, user }) {
        const body: AccountSettingsResponse = {
          data: await accounts.getSettings(user, parameters.accountId),
        };

        return json(body);
      },
      method: HttpMethodEnum.GET,
      pattern: SETTINGS_PATH,
    },
    {
      async handle({ parameters, request, user }) {
        const input = await readJsonObject(request);

        const problems: FieldError[] = [];

        rejectUnknownFields(input, [RequestFieldEnum.NAME], problems);

        const rawName = input[RequestFieldEnum.NAME];

        const name = typeof rawName === 'string' ? rawName.trim() : '';

        if (rawName === undefined) {
          problems.push({
            code: FieldErrorCodeEnum.REQUIRED,
            field: RequestFieldEnum.NAME,
          });
        } else if (
          name.length === 0 ||
          [...name].length > ACCOUNT_NAME_MAXIMUM_LENGTH
        ) {
          problems.push({
            code: FieldErrorCodeEnum.INVALID,
            field: RequestFieldEnum.NAME,
          });
        }

        if (problems.length > 0) throw validationFailed(problems);

        const body: AccountSettingsResponse = {
          data: await accounts.updateSettings(user, parameters.accountId, name),
        };

        return json(body);
      },
      method: HttpMethodEnum.PATCH,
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
      method: HttpMethodEnum.GET,
      pattern: MEMBERS_PATH,
    },
    {
      async handle({ parameters, request, user }) {
        const input = await readJsonObject(request);

        const problems: FieldError[] = [];

        rejectUnknownFields(input, [RequestFieldEnum.ACCESS], problems);

        const access = parseAccess(
          input[RequestFieldEnum.ACCESS],
          true,
          problems,
        );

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
      method: HttpMethodEnum.PATCH,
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
      method: HttpMethodEnum.DELETE,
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
      method: HttpMethodEnum.GET,
      pattern: INVITATIONS_PATH,
    },
    {
      async handle({ parameters, request, user }) {
        const input = await readJsonObject(request);

        const problems: FieldError[] = [];

        rejectUnknownFields(
          input,
          [RequestFieldEnum.ACCESS, RequestFieldEnum.EMAIL],
          problems,
        );

        const access = parseAccess(
          input[RequestFieldEnum.ACCESS],
          false,
          problems,
        );

        const rawEmail = input[RequestFieldEnum.EMAIL];

        const email =
          typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';

        if (email.length === 0) {
          problems.push({
            code: FieldErrorCodeEnum.REQUIRED,
            field: RequestFieldEnum.EMAIL,
          });
        } else if (
          email.length > EMAIL_MAXIMUM_LENGTH ||
          !EMAIL_PATTERN.test(email)
        ) {
          problems.push({
            code: FieldErrorCodeEnum.INVALID,
            field: RequestFieldEnum.EMAIL,
          });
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

        return json(body, HttpStatusEnum.CREATED);
      },
      method: HttpMethodEnum.POST,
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
      method: HttpMethodEnum.POST,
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
      method: HttpMethodEnum.DELETE,
      pattern: INVITATION_PATH,
    },
    {
      async handle({ context, request, user }) {
        const fields = await readFields(request, {
          token: (value) =>
            TOKEN_PATTERN.test(value) ? null : FieldErrorCodeEnum.INVALID,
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
      method: HttpMethodEnum.POST,
      pattern: INVITATION_ACCEPT_PATH,
    },
  ];

  return createUserRoutes(routes, requireUser, appOrigin, accountApiError);
}
