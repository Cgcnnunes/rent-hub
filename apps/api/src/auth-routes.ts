import type {
  AcceptedResponse,
  LoginResponse,
  ProfileResponse,
} from '@rent-hub/contracts';
import {
  API_BASE_PATH,
  FieldErrorCodeEnum,
  HttpHeaderEnum,
  HttpMethodEnum,
  HttpStatusEnum,
  RequestFieldEnum,
} from '@rent-hub/contracts';

import {
  EMAIL_MAXIMUM_LENGTH,
  PASSWORD_MAXIMUM_LENGTH,
  PASSWORD_MINIMUM_LENGTH,
} from './application/auth/auth-policy.ts';
import type {
  AcceptedResult,
  AuthService,
  AuthenticatedUser,
  ConfirmResult,
} from './application/auth/auth-service.ts';
import {
  challengeInvalid,
  emailNotVerified,
  invalidCredentials,
  originNotAllowed,
  rateLimited,
  unauthenticated,
  validationFailed,
} from './errors.ts';
import type { Route } from './handler.ts';
import { NO_STORE } from './http.ts';
import type { RequestContext } from './http.ts';
import { readFields } from './request-body.ts';
import type { FieldValidator } from './request-body.ts';
import {
  clearedSessionCookie,
  readSessionToken,
  sessionCookie,
} from './session-cookie.ts';

const AUTH_PATH = `${API_BASE_PATH}/auth`;

const REGISTER_PATH = `${AUTH_PATH}/register`;

const VERIFICATION_CONFIRM_PATH = `${AUTH_PATH}/email-verification/confirm`;

const VERIFICATION_RESEND_PATH = `${AUTH_PATH}/email-verification/resend`;

const LOGIN_PATH = `${AUTH_PATH}/login`;

const LOGOUT_PATH = `${AUTH_PATH}/logout`;

const LOGOUT_ALL_PATH = `${AUTH_PATH}/logout-all`;

const PASSWORD_CHANGE_PATH = `${AUTH_PATH}/password-change`;

const PASSWORD_RESET_REQUEST_PATH = `${AUTH_PATH}/password-reset/request`;

const PASSWORD_RESET_CONFIRM_PATH = `${AUTH_PATH}/password-reset/confirm`;

const PROFILE_PATH = `${API_BASE_PATH}/me`;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

const NO_STORE_HEADERS = { [HttpHeaderEnum.CACHE_CONTROL]: NO_STORE };

const CLEAR_COOKIE_HEADERS = {
  ...NO_STORE_HEADERS,
  [HttpHeaderEnum.SET_COOKIE]: clearedSessionCookie(),
};

const validateEmail: FieldValidator = (value) =>
  value.trim().length > EMAIL_MAXIMUM_LENGTH ||
  !EMAIL_PATTERN.test(value.trim())
    ? FieldErrorCodeEnum.INVALID
    : null;

const validateNewPassword: FieldValidator = (value) => {
  const length = [...value].length;

  if (length < PASSWORD_MINIMUM_LENGTH) return FieldErrorCodeEnum.TOO_SHORT;

  return length > PASSWORD_MAXIMUM_LENGTH ? FieldErrorCodeEnum.TOO_LONG : null;
};

const validateSubmittedPassword: FieldValidator = (value) =>
  [...value].length > PASSWORD_MAXIMUM_LENGTH
    ? FieldErrorCodeEnum.INVALID
    : null;

const validateToken: FieldValidator = (value) =>
  TOKEN_PATTERN.test(value) ? null : FieldErrorCodeEnum.INVALID;

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

function accepted(result: AcceptedResult): Response {
  if (result.kind === 'limited') throw rateLimited(result.retryAfterSeconds);

  const body: AcceptedResponse = { data: { status: 'accepted' } };

  return Response.json(body, {
    headers: NO_STORE_HEADERS,
    status: HttpStatusEnum.ACCEPTED,
  });
}

function confirmed(result: ConfirmResult): Response {
  if (result.kind === 'limited') throw rateLimited(result.retryAfterSeconds);

  if (result.kind === 'invalid') throw challengeInvalid();

  return new Response(null, {
    headers: NO_STORE_HEADERS,
    status: HttpStatusEnum.NO_CONTENT,
  });
}

export type RequireUser = (request: Request) => Promise<AuthenticatedUser>;

export function createRequireUser(auth: AuthService): RequireUser {
  return async (request) => {
    const token = readSessionToken(request);

    const user = token ? await auth.authenticate(token) : null;

    if (!user) throw unauthenticated(CLEAR_COOKIE_HEADERS);

    return user;
  };
}

export function createAuthRoutes(auth: AuthService, appOrigin: string): Route {
  const requireUser = createRequireUser(auth);

  const posts: Record<
    string,
    (request: Request, context: RequestContext) => Promise<Response>
  > = {
    async [REGISTER_PATH](request, context) {
      const fields = await readFields(request, {
        email: validateEmail,
        password: validateNewPassword,
      });

      return accepted(
        await auth.register(
          normalizeEmail(fields.email),
          fields.password,
          context.clientAddress,
        ),
      );
    },

    async [VERIFICATION_CONFIRM_PATH](request, context) {
      const fields = await readFields(request, { token: validateToken });

      return confirmed(
        await auth.confirmEmail(fields.token, context.clientAddress),
      );
    },

    async [VERIFICATION_RESEND_PATH](request, context) {
      const fields = await readFields(request, { email: validateEmail });

      return accepted(
        await auth.resendVerification(
          normalizeEmail(fields.email),
          context.clientAddress,
        ),
      );
    },

    async [LOGIN_PATH](request, context) {
      const fields = await readFields(request, {
        email: validateEmail,
        password: validateSubmittedPassword,
      });

      const result = await auth.login(
        normalizeEmail(fields.email),
        fields.password,
        context.clientAddress,
      );

      if (result.kind === 'limited') {
        throw rateLimited(result.retryAfterSeconds);
      }

      if (result.kind === 'invalid') throw invalidCredentials();

      if (result.kind === 'unverified') throw emailNotVerified();

      const body: LoginResponse = { data: { user: result.user } };

      return Response.json(body, {
        headers: {
          ...NO_STORE_HEADERS,
          [HttpHeaderEnum.SET_COOKIE]: sessionCookie(
            result.token,
            result.maxAgeSeconds,
          ),
        },
      });
    },

    async [LOGOUT_PATH](request) {
      await auth.logout(await requireUser(request));

      return new Response(null, {
        headers: CLEAR_COOKIE_HEADERS,
        status: HttpStatusEnum.NO_CONTENT,
      });
    },

    async [LOGOUT_ALL_PATH](request) {
      await auth.logoutAll(await requireUser(request));

      return new Response(null, {
        headers: CLEAR_COOKIE_HEADERS,
        status: HttpStatusEnum.NO_CONTENT,
      });
    },

    async [PASSWORD_CHANGE_PATH](request) {
      const user = await requireUser(request);

      const fields = await readFields(request, {
        currentPassword: validateSubmittedPassword,
        newPassword: validateNewPassword,
      });

      const result = await auth.changePassword(
        user,
        fields.currentPassword,
        fields.newPassword,
      );

      if (result.kind === 'invalid') {
        throw validationFailed([
          {
            code: FieldErrorCodeEnum.INVALID,
            field: RequestFieldEnum.CURRENT_PASSWORD,
          },
        ]);
      }

      return new Response(null, {
        headers: CLEAR_COOKIE_HEADERS,
        status: HttpStatusEnum.NO_CONTENT,
      });
    },

    async [PASSWORD_RESET_REQUEST_PATH](request, context) {
      const fields = await readFields(request, { email: validateEmail });

      return accepted(
        await auth.requestPasswordReset(
          normalizeEmail(fields.email),
          context.clientAddress,
        ),
      );
    },

    async [PASSWORD_RESET_CONFIRM_PATH](request, context) {
      const fields = await readFields(request, {
        password: validateNewPassword,
        token: validateToken,
      });

      return confirmed(
        await auth.confirmPasswordReset(
          fields.token,
          fields.password,
          context.clientAddress,
        ),
      );
    },
  };

  return async (request, url, context) => {
    if (
      request.method === HttpMethodEnum.GET &&
      url.pathname === PROFILE_PATH
    ) {
      const profile = await auth.getProfile(await requireUser(request));

      const body: ProfileResponse = { data: profile };

      return Response.json(body, { headers: NO_STORE_HEADERS });
    }

    if (
      request.method !== HttpMethodEnum.POST ||
      !Object.hasOwn(posts, url.pathname)
    ) {
      return null;
    }

    if (request.headers.get(HttpHeaderEnum.ORIGIN) !== appOrigin) {
      throw originNotAllowed();
    }

    return posts[url.pathname](request, context);
  };
}
