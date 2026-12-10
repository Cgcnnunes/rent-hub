'use client';

import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { DoneSignIn, EmailRequestForm } from '../_components';
import {
  PagePathEnum,
  confirmEmail,
  failureMessage,
  isInvalidLink,
  resendVerification,
  useLinkToken,
  useTokenAttempt,
} from '../_lib';

export function VerifyEmail(): ReactNode {
  const { ready, token } = useLinkToken();

  const { outcome, retry } = useTokenAttempt(token, confirmEmail);

  if (!ready || (token !== null && outcome === null)) {
    return <p role="status">{MESSAGES.verifyChecking}</p>;
  }

  if (outcome?.ok) {
    return <DoneSignIn message={MESSAGES.verifyDone} />;
  }

  if (outcome && !isInvalidLink(outcome)) {
    return (
      <>
        <p className="notice notice--danger" role="alert">
          {failureMessage(outcome)}
        </p>
        <div className="form__actions">
          <button className="button" onClick={retry} type="button">
            {MESSAGES.retry}
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <p className="notice notice--danger" role="alert">
        {MESSAGES.verifyInvalid}
      </p>
      <h2 className="panel__title">{MESSAGES.verifyResendTitle}</h2>
      <EmailRequestForm
        doneMessage={MESSAGES.verifyResendDone}
        send={resendVerification}
        submitLabel={MESSAGES.verifyResendSubmit}
      />
      <p className="form__links">
        <Link href={PagePathEnum.SIGN_IN}>{MESSAGES.signInLink}</Link>
      </p>
    </>
  );
}
