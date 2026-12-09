'use client';

import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { ErrorCodeEnum } from '@rent-hub/contracts';

import {
  EmailField,
  FormError,
  PasswordField,
  useEmailForm,
} from '../_components';
import type { ApiFailure } from '../_lib';
import {
  PagePathEnum,
  failureMessage,
  isAcceptablePassword,
  register,
} from '../_lib';

function registerMessage(failure: ApiFailure): string {
  return failure.code === ErrorCodeEnum.VALIDATION_FAILED
    ? MESSAGES.registerInvalid
    : failureMessage(failure);
}

export function RegisterForm(): ReactNode {
  const [password, setPassword] = useState('');

  const { busy, done, email, error, setEmail, submit } = useEmailForm({
    check: () =>
      isAcceptablePassword(password) ? null : MESSAGES.passwordInvalid,
    failureOf: registerMessage,
    send: (address) => register(address, password),
  });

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
