'use client';

import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  ErrorCodeEnum,
  HttpMethodEnum,
  HttpStatusEnum,
} from '@rent-hub/contracts';

import { apiRequest, parseNothing } from '../_lib/api';
import type { ApiResult } from '../_lib/api';
import { isInvalidLink } from '../_lib/auth-api';
import { useLinkToken } from '../_lib/location-hash';
import { acceptInvitation } from '../_lib/members-api';
import { failureMessage } from '../_lib/messages';
import { PagePathEnum } from '../_lib/paths';
import {
  ACCOUNT_STORAGE_KEY,
  forgetSession,
  rememberInvitation,
} from '../_lib/storage';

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
      } else if (outcome.status === HttpStatusEnum.UNAUTHORIZED) {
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
          <Link
            className="button button--primary"
            href={PagePathEnum.DASHBOARD}
          >
            {MESSAGES.acceptOpenAccount}
          </Link>
        </p>
      </>
    );
  }

  if (outcome?.status === HttpStatusEnum.UNAUTHORIZED) {
    return (
      <>
        <p className="notice">{MESSAGES.acceptSignInRequired}</p>
        <p className="form__links">
          <Link className="button button--primary" href={PagePathEnum.SIGN_IN}>
            {MESSAGES.signInLink}
          </Link>
          <Link href={PagePathEnum.REGISTER}>
            {MESSAGES.signInRegisterLink}
          </Link>
        </p>
      </>
    );
  }

  if (outcome?.code === ErrorCodeEnum.INVITATION_EMAIL_MISMATCH) {
    const switchUser = (): void => {
      setLeaving(true);

      void apiRequest(
        HttpMethodEnum.POST,
        '/auth/logout',
        parseNothing,
        {},
      ).then(() => {
        forgetSession();

        rememberInvitation(token);

        router.replace(PagePathEnum.SIGN_IN);
      });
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
