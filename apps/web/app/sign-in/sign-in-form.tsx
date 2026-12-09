'use client';

import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import {
  EmailLinkPathEnum,
  ErrorCodeEnum,
  HttpMethodEnum,
} from '@rent-hub/contracts';

import { DASHBOARD_PATH } from '../_components/navigation';
import { apiRequest, parseNothing } from '../_lib/api';
import type { ApiFailure } from '../_lib/api';
import { resendVerification } from '../_lib/auth-api';
import { useLocationHash } from '../_lib/location-hash';
import { failureMessage } from '../_lib/messages';
import {
  FORGOT_PASSWORD_PATH,
  PASSWORD_CHANGED_HASH,
  REGISTER_PATH,
  TOKEN_HASH_PREFIX,
} from '../_lib/paths';
import { takeInvitation } from '../_lib/storage';

type Resend = 'failed' | 'hidden' | 'offered' | 'sending' | 'sent';

function signInMessage(failure: ApiFailure): string {
  if (
    failure.code === ErrorCodeEnum.INVALID_CREDENTIALS ||
    failure.code === ErrorCodeEnum.VALIDATION_FAILED
  ) {
    return MESSAGES.signInInvalid;
  }

  if (failure.code === ErrorCodeEnum.EMAIL_NOT_VERIFIED) {
    return MESSAGES.signInUnverified;
  }

  return failureMessage(failure);
}

export function SignInForm(): ReactNode {
  const router = useRouter();

  const [email, setEmail] = useState('');

  const [password, setPassword] = useState('');

  const [error, setError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);

  const [resend, setResend] = useState<Resend>('hidden');

  const [resendError, setResendError] = useState<string | null>(null);

  const passwordChanged = useLocationHash() === PASSWORD_CHANGED_HASH;

  const emailId = useId();

  const passwordId = useId();

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();

    if (email.trim().length === 0 || password.length === 0) {
      setError(MESSAGES.signInRequired);

      return;
    }

    setBusy(true);

    setError(null);

    setResend('hidden');

    void apiRequest(HttpMethodEnum.POST, '/auth/login', parseNothing, {
      email: email.trim(),
      password,
    }).then((result) => {
      if (result.ok) {
        // An invitation link opened before signing in is resumed here.
        const invitation = takeInvitation();

        router.replace(
          invitation
            ? `${EmailLinkPathEnum.ACCEPT_INVITATION}${TOKEN_HASH_PREFIX}${invitation}`
            : DASHBOARD_PATH,
        );

        return;
      }

      setBusy(false);

      setError(signInMessage(result));

      if (result.code === ErrorCodeEnum.EMAIL_NOT_VERIFIED)
        setResend('offered');
    });
  };

  const sendAgain = (): void => {
    setResend('sending');

    void resendVerification(email.trim()).then((result) => {
      if (result.ok) {
        setError(null);

        setResend('sent');
      } else {
        setResendError(failureMessage(result));

        setResend('failed');
      }
    });
  };

  return (
    <>
      <form className="form" noValidate onSubmit={submit}>
        {passwordChanged && !error ? (
          <p className="notice" role="status">
            {MESSAGES.signInPasswordChanged}
          </p>
        ) : null}
        {error ? (
          <p className="notice notice--danger" role="alert">
            {error}
          </p>
        ) : null}
        {resend === 'failed' ? (
          <p className="notice notice--danger" role="alert">
            {resendError}
          </p>
        ) : null}
        {resend === 'sent' ? (
          <p className="notice" role="status">
            {MESSAGES.verifyResendDone}
          </p>
        ) : null}
        {resend === 'offered' || resend === 'sending' || resend === 'failed' ? (
          <div className="form__actions">
            <button
              className="button"
              disabled={resend === 'sending'}
              onClick={sendAgain}
              type="button"
            >
              {MESSAGES.verifyResendSubmit}
            </button>
          </div>
        ) : null}
        <div className="field">
          <label className="field__label" htmlFor={emailId}>
            {MESSAGES.signInEmailLabel}
          </label>
          <input
            autoComplete="username"
            className="input"
            id={emailId}
            inputMode="email"
            onChange={(event) => setEmail(event.target.value)}
            type="email"
            value={email}
          />
        </div>
        <div className="field">
          <label className="field__label" htmlFor={passwordId}>
            {MESSAGES.signInPasswordLabel}
          </label>
          <input
            autoComplete="current-password"
            className="input"
            id={passwordId}
            onChange={(event) => setPassword(event.target.value)}
            type="password"
            value={password}
          />
        </div>
        <div className="form__actions">
          <button
            className="button button--primary"
            disabled={busy}
            type="submit"
          >
            {MESSAGES.signInSubmit}
          </button>
        </div>
      </form>
      <p className="form__links">
        <Link href={FORGOT_PASSWORD_PATH}>{MESSAGES.signInForgotLink}</Link>
        <Link href={REGISTER_PATH}>{MESSAGES.signInRegisterLink}</Link>
      </p>
    </>
  );
}
