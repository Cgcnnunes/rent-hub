'use client';

import type { AreaAccess, Member } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';

import {
  AccessDetails,
  AccessEditor,
  accessSummary,
} from '../../../_components/access-editor';
import { ConfirmDialog } from '../../../_components/confirm-dialog';
import { changeAccess, removeMember } from '../../../_lib/members-api';
import { ROLE_LABELS } from '../../../_lib/messages';

import { memberFailureMessage } from './member-messages';

interface Editing {
  draft: AreaAccess;
  userId: string;
}

function emailOf(member: Member): string {
  return member.email ?? MESSAGES.memberUnknownEmail;
}

export function MemberList({
  accountId,
  announce,
  members,
  onMembers,
}: {
  accountId: string;
  announce: (text: string) => void;
  members: Member[];
  onMembers: (members: Member[]) => void;
}): ReactNode {
  const [editing, setEditing] = useState<Editing | null>(null);

  const [removing, setRemoving] = useState<Member | null>(null);

  const [busy, setBusy] = useState(false);

  const [error, setError] = useState<string | null>(null);

  const stop = (): void => {
    setEditing(null);

    setRemoving(null);

    setBusy(false);

    setError(null);
  };

  const save = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();

    if (!editing) return;

    setBusy(true);

    setError(null);

    void changeAccess(accountId, editing.userId, editing.draft).then(
      (result) => {
        if (!result.ok) {
          setBusy(false);

          setError(memberFailureMessage(result));

          return;
        }

        onMembers(
          members.map((member) =>
            member.userId === result.data.userId ? result.data : member,
          ),
        );

        announce(MESSAGES.memberAccessSaved);

        stop();
      },
    );
  };

  const remove = (): void => {
    if (!removing) return;

    setBusy(true);

    setError(null);

    void removeMember(accountId, removing.userId).then((result) => {
      if (!result.ok) {
        setBusy(false);

        setError(memberFailureMessage(result));

        return;
      }

      onMembers(members.filter((member) => member.userId !== removing.userId));

      announce(MESSAGES.memberRemoved);

      stop();
    });
  };

  return (
    <>
      <ul className="people">
        {members.map((member) => {
          const email = emailOf(member);

          const draft =
            editing?.userId === member.userId ? editing.draft : null;

          return (
            <li className="people__item" key={member.userId}>
              <div className="people__head">
                <span className="people__name">{email}</span>
                <span className="badge">{ROLE_LABELS[member.role]}</span>
              </div>
              <p className="people__summary">{accessSummary(member.access)}</p>
              {draft ? (
                <form className="form" noValidate onSubmit={save}>
                  <h3 className="people__editing">
                    {MESSAGES.memberAccessTitle} {email}
                  </h3>
                  {error ? (
                    <p className="notice notice--danger" role="alert">
                      {error}
                    </p>
                  ) : null}
                  <AccessEditor
                    onChange={(next) =>
                      setEditing({ draft: next, userId: member.userId })
                    }
                    value={draft}
                  />
                  <div className="form__actions">
                    <button
                      className="button button--primary"
                      disabled={busy}
                      type="submit"
                    >
                      {MESSAGES.save}
                    </button>
                    <button
                      className="button"
                      disabled={busy}
                      onClick={stop}
                      type="button"
                    >
                      {MESSAGES.cancel}
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <AccessDetails access={member.access} />
                  {member.role === 'member' ? (
                    <div className="form__actions">
                      <button
                        aria-label={`${MESSAGES.memberEditAccess}: ${email}`}
                        className="button"
                        onClick={() => {
                          stop();

                          setEditing({
                            draft: member.access,
                            userId: member.userId,
                          });
                        }}
                        type="button"
                      >
                        {MESSAGES.memberEditAccess}
                      </button>
                      <button
                        aria-label={`${MESSAGES.memberRemove}: ${email}`}
                        className="button button--danger"
                        onClick={() => {
                          stop();

                          setRemoving(member);
                        }}
                        type="button"
                      >
                        {MESSAGES.memberRemove}
                      </button>
                    </div>
                  ) : null}
                </>
              )}
            </li>
          );
        })}
      </ul>
      <ConfirmDialog
        busy={busy}
        confirmLabel={MESSAGES.memberRemoveTitle}
        description={`${removing ? emailOf(removing) : ''} ${MESSAGES.memberRemoveConfirm}`}
        error={removing ? error : null}
        onCancel={stop}
        onConfirm={remove}
        open={removing !== null}
        title={MESSAGES.memberRemoveTitle}
      />
    </>
  );
}
