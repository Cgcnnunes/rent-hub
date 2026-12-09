'use client';

import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';

import { FormError, PasswordField } from '../_components/fields';
import {
  confirmPasswordReset,
  isAcceptablePassword,
  isInvalidLink,
} from '../_lib/auth-api';
import { useLinkToken } from '../_lib/location-hash';
import { failureMessage } from '../_lib/messages';
import { PagePathEnum } from '../_lib/paths';

type Stage = 'done' | 'form' | 'invalid';

export function ResetPassword(): ReactNode {
  const { ready, token } = useLinkToken();

  const [password, setPassword] = useState('');

  const [error, setError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);

  const [stage, setStage] = useState<Stage>('form');

  if (!ready) return <p role="status">{MESSAGES.loading}</p>;

  if (stage === 'done') {
    return (
      <>
        <p className="notice" role="status">
          {MESSAGES.resetDone}
        </p>
        <p className="form__links">
          <Link className="button button--primary" href={PagePathEnum.SIGN_IN}>
            {MESSAGES.signInLink}
          </Link>
        </p>
      </>
    );
  }

  if (token === null || stage === 'invalid') {
    return (
      <>
        <p className="notice notice--danger" role="alert">
          {MESSAGES.resetInvalid}
        </p>
        <p className="form__links">
          <Link href={PagePathEnum.FORGOT_PASSWORD}>
            {MESSAGES.resetRequestLink}
          </Link>
        </p>
      </>
    );
  }

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();

    if (!isAcceptablePassword(password)) {
      setError(MESSAGES.passwordInvalid);

      return;
    }

    setBusy(true);

    setError(null);

    void confirmPasswordReset(token, password).then((result) => {
      setBusy(false);

      if (result.ok) {
        setStage('done');
      } else if (isInvalidLink(result)) {
        setStage('invalid');
      } else {
        setError(failureMessage(result));
      }
    });
  };

  return (
    <form className="form" noValidate onSubmit={submit}>
      <p className="panel__description">{MESSAGES.resetDescription}</p>
      <FormError message={error} />
      <PasswordField
        autoComplete="new-password"
        help={MESSAGES.passwordHelp}
        label={MESSAGES.newPasswordLabel}
        onChange={setPassword}
        value={password}
      />
      <div className="form__actions">
        <button
          className="button button--primary"
          disabled={busy}
          type="submit"
        >
          {MESSAGES.resetSubmit}
        </button>
      </div>
    </form>
  );
}
