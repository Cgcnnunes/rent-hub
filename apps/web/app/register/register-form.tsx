'use client';

import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { ErrorCodeEnum } from '@rent-hub/contracts';

import { EmailField, FormError, PasswordField } from '../_components/fields';
import type { ApiFailure } from '../_lib/api';
import { isAcceptablePassword, register } from '../_lib/auth-api';
import { failureMessage } from '../_lib/messages';
import { PagePathEnum } from '../_lib/paths';

function registerMessage(failure: ApiFailure): string {
  return failure.code === ErrorCodeEnum.VALIDATION_FAILED
    ? MESSAGES.registerInvalid
    : failureMessage(failure);
}

export function RegisterForm(): ReactNode {
  const [email, setEmail] = useState('');

  const [password, setPassword] = useState('');

  const [error, setError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);

  const [done, setDone] = useState(false);

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();

    const address = email.trim();

    if (address.length === 0) {
      setError(MESSAGES.emailRequired);

      return;
    }

    if (!isAcceptablePassword(password)) {
      setError(MESSAGES.passwordInvalid);

      return;
    }

    setBusy(true);

    setError(null);

    void register(address, password).then((result) => {
      setBusy(false);

      if (result.ok) {
        setDone(true);
      } else {
        setError(registerMessage(result));
      }
    });
  };

  if (done) {
    return (
      <>
        <p className="notice" role="status">
          {MESSAGES.registerDone}
        </p>
        <p className="form__links">
          <Link href={PagePathEnum.SIGN_IN}>{MESSAGES.signInLink}</Link>
        </p>
      </>
    );
  }

  return (
    <>
      <form className="form" noValidate onSubmit={submit}>
        <FormError message={error} />
        <EmailField onChange={setEmail} value={email} />
        <PasswordField
          autoComplete="new-password"
          help={MESSAGES.passwordHelp}
          label={MESSAGES.signInPasswordLabel}
          onChange={setPassword}
          value={password}
        />
        <div className="form__actions">
          <button
            className="button button--primary"
            disabled={busy}
            type="submit"
          >
            {MESSAGES.registerSubmit}
          </button>
        </div>
      </form>
      <p className="form__links">
        <Link href={PagePathEnum.SIGN_IN}>{MESSAGES.registerSignInLink}</Link>
      </p>
    </>
  );
}
