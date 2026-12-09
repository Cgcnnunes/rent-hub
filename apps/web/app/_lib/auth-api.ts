import {
  ErrorCodeEnum,
  HttpMethodEnum,
  PASSWORD_MAXIMUM_LENGTH,
  PASSWORD_MINIMUM_LENGTH,
  RequestFieldEnum,
} from '@rent-hub/contracts';

import { apiRequest, parseNothing } from './api';
import type { ApiFailure, ApiResult } from './api';

export type Outcome = ApiResult<true>;

function post(path: string, body: unknown): Promise<Outcome> {
  return apiRequest(HttpMethodEnum.POST, path, parseNothing, body);
}

export function register(email: string, password: string): Promise<Outcome> {
  return post('/auth/register', { email, password });
}

export function confirmEmail(token: string): Promise<Outcome> {
  return post('/auth/email-verification/confirm', { token });
}

export function resendVerification(email: string): Promise<Outcome> {
  return post('/auth/email-verification/resend', { email });
}

export function requestPasswordReset(email: string): Promise<Outcome> {
  return post('/auth/password-reset/request', { email });
}

export function confirmPasswordReset(
  token: string,
  password: string,
): Promise<Outcome> {
  return post('/auth/password-reset/confirm', { password, token });
}

export function changePassword(
  currentPassword: string,
  newPassword: string,
): Promise<Outcome> {
  return post('/auth/password-change', { currentPassword, newPassword });
}

// Counts characters the way the API does, so a rejected length is caught before sending.
export function isAcceptablePassword(password: string): boolean {
  const { length } = [...password];

  return length >= PASSWORD_MINIMUM_LENGTH && length <= PASSWORD_MAXIMUM_LENGTH;
}

// The API answers a malformed token as a validation failure and a used or expired one as an invalid challenge.
export function isInvalidLink(failure: ApiFailure): boolean {
  return (
    failure.code === ErrorCodeEnum.CHALLENGE_INVALID ||
    (failure.code === ErrorCodeEnum.VALIDATION_FAILED &&
      failure.fields.includes(RequestFieldEnum.TOKEN))
  );
}
