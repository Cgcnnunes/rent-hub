'use client';

import type { AreaAccess, Invitation } from '@rent-hub/contracts';
import { MESSAGES, formatDate } from '@rent-hub/localization';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';

import {
  AccessDetails,
  AccessEditor,
  accessSummary,
  uniformAccess,
} from '../../../_components/access-editor';
import { ConfirmDialog } from '../../../_components/confirm-dialog';
import { EmailField, FormError } from '../../../_components/fields';
import { useSession } from '../../../_components/session';
import {
  DEFAULT_INVITATION_LEVEL,
  invite,
  resendInvitation,
  revokeInvitation,
} from '../../../_lib/members-api';

import { memberFailureMessage } from './member-messages';

const DEFAULT_ACCESS = uniformAccess(DEFAULT_INVITATION_LEVEL);

export function InvitationSection({
  accountId,
  announce,
  invitations,
  onInvitations,
}: {
  accountId: string;
  announce: (text: string) => void;
  invitations: Invitation[];
  onInvitations: (invitations: Invitation[]) => void;
}): ReactNode {
  const { preferences } = useSession();

  const [email, setEmail] = useState('');

  const [access, setAccess] = useState<AreaAccess>(DEFAULT_ACCESS);

  const [sending, setSending] = useState(false);

  const [formError, setFormError] = useState<string | null>(null);

  const [listError, setListError] = useState<string | null>(null);

  const [resendingId, setResendingId] = useState<string | null>(null);

  const [revoking, setRevoking] = useState<Invitation | null>(null);

  const [revokeBusy, setRevokeBusy] = useState(false);

  const [revokeError, setRevokeError] = useState<string | null>(null);

  const send = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();

    const address = email.trim();

    if (address.length === 0) {
      setFormError(MESSAGES.emailRequired);

      return;
    }

    setSending(true);

    setFormError(null);

    void invite(accountId, address, access).then((result) => {
      setSending(false);

      if (!result.ok) {
        setFormError(memberFailureMessage(result));

        return;
      }

      // Inviting an address again replaces its expired invitation.
      onInvitations([
        result.data,
        ...invitations.filter((entry) => entry.email !== result.data.email),
      ]);

      setEmail('');

      setAccess(DEFAULT_ACCESS);

      announce(MESSAGES.inviteSent);
    });
  };

  const resend = (invitation: Invitation): void => {
    setResendingId(invitation.id);

    setListError(null);

    void resendInvitation(accountId, invitation.id).then((result) => {
      setResendingId(null);

      if (!result.ok) {
        setListError(memberFailureMessage(result));

        return;
      }

      onInvitations(
        invitations.map((entry) =>
          entry.id === result.data.id ? result.data : entry,
        ),
      );

      announce(MESSAGES.invitationResent);
    });
  };

  const closeRevoke = (): void => {
    setRevoking(null);

    setRevokeBusy(false);

    setRevokeError(null);
  };

  const revoke = (): void => {
    if (!revoking) return;

    setRevokeBusy(true);

    setRevokeError(null);

    void revokeInvitation(accountId, revoking.id).then((result) => {
      if (!result.ok) {
        setRevokeBusy(false);

        setRevokeError(memberFailureMessage(result));

        return;
      }

      onInvitations(invitations.filter((entry) => entry.id !== revoking.id));

      announce(MESSAGES.invitationRevoked);

      closeRevoke();
    });
  };

  return (
    <>
      <form className="form" noValidate onSubmit={send}>
        <h3 className="people__editing">{MESSAGES.inviteTitle}</h3>
        <FormError message={formError} />
        <EmailField onChange={setEmail} value={email} />
        <p className="notice">{MESSAGES.inviteDefaultNotice}</p>
        <AccessEditor onChange={setAccess} value={access} />
        <p className="people__summary">
          {MESSAGES.inviteAccessLabel}: {accessSummary(access)}
        </p>
        <div className="form__actions">
          <button
            className="button button--primary"
            disabled={sending}
            type="submit"
          >
            {MESSAGES.inviteSubmit}
          </button>
        </div>
      </form>
      <h3 className="people__editing">{MESSAGES.invitationsPendingTitle}</h3>
      <FormError message={listError} />
      {invitations.length === 0 ? (
        <p className="people__summary">{MESSAGES.invitationsEmpty}</p>
      ) : (
        <ul className="people">
          {invitations.map((invitation) => (
            <li className="people__item" key={invitation.id}>
              <div className="people__head">
                <span className="people__name">{invitation.email}</span>
                <span className="badge">
                  {invitation.expired
                    ? MESSAGES.invitationExpired
                    : `${MESSAGES.invitationExpires} ${formatDate(new Date(invitation.expiresAt), preferences)}`}
                </span>
              </div>
              <p className="people__summary">
                {accessSummary(invitation.access)}
              </p>
              <AccessDetails access={invitation.access} />
              <div className="form__actions">
                <button
                  aria-label={`${MESSAGES.invitationResend}: ${invitation.email}`}
                  className="button"
                  disabled={resendingId === invitation.id}
                  onClick={() => resend(invitation)}
                  type="button"
                >
                  {MESSAGES.invitationResend}
                </button>
                <button
                  aria-label={`${MESSAGES.invitationRevoke}: ${invitation.email}`}
                  className="button button--danger"
                  onClick={() => setRevoking(invitation)}
                  type="button"
                >
                  {MESSAGES.invitationRevoke}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        busy={revokeBusy}
        confirmLabel={MESSAGES.invitationRevokeTitle}
        description={`${revoking?.email ?? ''} ${MESSAGES.invitationRevokeConfirm}`}
        error={revokeError}
        onCancel={closeRevoke}
        onConfirm={revoke}
        open={revoking !== null}
        title={MESSAGES.invitationRevokeTitle}
      />
    </>
  );
}
