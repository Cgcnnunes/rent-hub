'use client';

import { MESSAGES } from '@rent-hub/localization';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';

import { DASHBOARD_PATH } from '../_components/navigation';
import {
  EMAIL_NOT_VERIFIED_CODE,
  INVALID_CREDENTIALS_CODE,
  apiRequest,
  parseNothing,
} from '../_lib/api';
import type { ApiFailure } from '../_lib/api';
import { failureMessage } from '../_lib/messages';

const POST_METHOD = 'POST';

const VALIDATION_FAILED_CODE = 'VALIDATION_FAILED';

function signInMessage(failure: ApiFailure): string {
  if (
    failure.code === INVALID_CREDENTIALS_CODE ||
    failure.code === VALIDATION_FAILED_CODE
  ) {
    return MESSAGES.signInInvalid;
  }

  if (failure.code === EMAIL_NOT_VERIFIED_CODE) {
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

    void apiRequest(POST_METHOD, '/auth/login', parseNothing, {
      email: email.trim(),
      password,
    }).then((result) => {
      if (result.ok) {
        router.replace(DASHBOARD_PATH);

        return;
      }

      setBusy(false);

      setError(signInMessage(result));
    });
  };

  return (
    <form className="form" noValidate onSubmit={submit}>
      {error ? (
        <p className="notice notice--danger" role="alert">
          {error}
        </p>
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
  );
}
