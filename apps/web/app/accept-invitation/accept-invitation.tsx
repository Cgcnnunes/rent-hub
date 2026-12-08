'use client';

import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { DASHBOARD_PATH } from '../_components/navigation';
import { UNAUTHORIZED_STATUS, apiRequest, parseNothing } from '../_lib/api';
import type { ApiResult } from '../_lib/api';
import { isInvalidLink } from '../_lib/auth-api';
import { useLinkToken } from '../_lib/location-hash';
import {
  INVITATION_EMAIL_MISMATCH_CODE,
  acceptInvitation,
} from '../_lib/members-api';
import { failureMessage } from '../_lib/messages';
import { REGISTER_PATH, SIGN_IN_PATH } from '../_lib/paths';
import {
  ACCOUNT_STORAGE_KEY,
  forgetSession,
  rememberInvitation,
} from '../_lib/storage';

const POST_METHOD = 'POST';

const NOT_STARTED = -1;

interface Attempt {
  number: number;
  outcome: ApiResult<string>;
}

export function AcceptInvitation(): ReactNode {
  const { ready, token } = useLinkToken();

  const router = useRouter();

  const [attempt, setAttempt] = useState(0);

  const [finished, setFinished] = useState<Attempt | null>(null);

  const [leaving, setLeaving] = useState(false);

  // An invitation is accepted once, so a repeated effect run must not send it again.
  const started = useRef(NOT_STARTED);

  useEffect(() => {
    if (token === null || started.current === attempt) return;

    started.current = attempt;

    void acceptInvitation(token).then((outcome) => {
      if (outcome.ok) {
        window.localStorage.setItem(ACCOUNT_STORAGE_KEY, outcome.data);
      } else if (outcome.status === UNAUTHORIZED_STATUS) {
        // Kept for this tab only, so signing in can return to the invitation.
        rememberInvitation(token);
      }

      setFinished({ number: attempt, outcome });
    });
  }, [attempt, token]);

  const outcome = finished?.number === attempt ? finished.outcome : null;

  if (!ready || (token !== null && outcome === null)) {
    return <p role="status">{MESSAGES.acceptChecking}</p>;
  }

  if (token === null || (outcome && !outcome.ok && isInvalidLink(outcome))) {
    return (
      <p className="notice notice--danger" role="alert">
        {MESSAGES.acceptInvalid}
      </p>
    );
  }

  if (outcome?.ok) {
    return (
      <>
        <p className="notice" role="status">
          {MESSAGES.acceptDone}
        </p>
        <p className="form__links">
          <Link className="button button--primary" href={DASHBOARD_PATH}>
            {MESSAGES.acceptOpenAccount}
          </Link>
        </p>
      </>
    );
  }

  if (outcome?.status === UNAUTHORIZED_STATUS) {
    return (
      <>
        <p className="notice">{MESSAGES.acceptSignInRequired}</p>
        <p className="form__links">
          <Link className="button button--primary" href={SIGN_IN_PATH}>
            {MESSAGES.signInLink}
          </Link>
          <Link href={REGISTER_PATH}>{MESSAGES.signInRegisterLink}</Link>
        </p>
      </>
    );
  }

  if (outcome?.code === INVITATION_EMAIL_MISMATCH_CODE) {
    const switchUser = (): void => {
      setLeaving(true);

      void apiRequest(POST_METHOD, '/auth/logout', parseNothing, {}).then(
        () => {
          forgetSession();

          rememberInvitation(token);

          router.replace(SIGN_IN_PATH);
        },
      );
    };

    return (
      <>
        <p className="notice notice--danger" role="alert">
          {MESSAGES.acceptMismatch}
        </p>
        <div className="form__actions">
          <button
            className="button"
            disabled={leaving}
            onClick={switchUser}
            type="button"
          >
            {MESSAGES.acceptSwitchUser}
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <p className="notice notice--danger" role="alert">
        {outcome ? failureMessage(outcome) : MESSAGES.errorGeneric}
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
