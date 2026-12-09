'use client';

import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { EmailRequestForm } from '../_components/email-request-form';
import {
  confirmEmail,
  isInvalidLink,
  resendVerification,
} from '../_lib/auth-api';
import type { Outcome } from '../_lib/auth-api';
import { useLinkToken } from '../_lib/location-hash';
import { failureMessage } from '../_lib/messages';
import { PagePathEnum } from '../_lib/paths';

const NOT_STARTED = -1;

interface Attempt {
  number: number;
  outcome: Outcome;
}

export function VerifyEmail(): ReactNode {
  const { ready, token } = useLinkToken();

  const [attempt, setAttempt] = useState(0);

  const [finished, setFinished] = useState<Attempt | null>(null);

  // A token works once, so a repeated effect run must not send it again.
  const started = useRef(NOT_STARTED);

  useEffect(() => {
    if (token === null || started.current === attempt) return;

    started.current = attempt;

    void confirmEmail(token).then((outcome) => {
      setFinished({ number: attempt, outcome });
    });
  }, [attempt, token]);

  const outcome = finished?.number === attempt ? finished.outcome : null;

  if (!ready || (token !== null && outcome === null)) {
    return <p role="status">{MESSAGES.verifyChecking}</p>;
  }

  if (outcome?.ok) {
    return (
      <>
        <p className="notice" role="status">
          {MESSAGES.verifyDone}
        </p>
        <p className="form__links">
          <Link className="button button--primary" href={PagePathEnum.SIGN_IN}>
            {MESSAGES.signInLink}
          </Link>
        </p>
      </>
    );
  }

  if (outcome && !isInvalidLink(outcome)) {
    return (
      <>
        <p className="notice notice--danger" role="alert">
          {failureMessage(outcome)}
        </p>
        <div className="form__actions">
          <button
            className="button"
            onClick={() => setAttempt((previous) => previous + 1)}
            type="button"
          >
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
