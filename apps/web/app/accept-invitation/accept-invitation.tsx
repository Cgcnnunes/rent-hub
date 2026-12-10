'use client';

import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { ReactNode } from 'react';
import {
  ErrorCodeEnum,
  HttpMethodEnum,
  HttpStatusEnum,
} from '@rent-hub/contracts';

import {
  ACCOUNT_STORAGE_KEY,
  PagePathEnum,
  acceptInvitation,
  apiRequest,
  failureMessage,
  forgetSession,
  isInvalidLink,
  parseNothing,
  rememberInvitation,
  useLinkToken,
  useTokenAttempt,
} from '../_lib';

export function AcceptInvitation(): ReactNode {
  const { ready, token } = useLinkToken();

  const router = useRouter();

  const [leaving, setLeaving] = useState(false);

  // A token works once: an accepted invitation opens its account, and one that needs a sign-in is kept for afterwards.
  const { outcome, retry } = useTokenAttempt(token, async (sent) => {
    const result = await acceptInvitation(sent);

    if (result.ok) {
      window.localStorage.setItem(ACCOUNT_STORAGE_KEY, result.data);
    } else if (result.status === HttpStatusEnum.UNAUTHORIZED) {
      // Kept for this tab only, so signing in can return to the invitation.
      rememberInvitation(sent);
    }

    return result;
  });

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
        <button className="button" onClick={retry} type="button">
          {MESSAGES.retry}
        </button>
      </div>
    </>
  );
}
