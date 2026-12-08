'use client';

import { MESSAGES } from '@rent-hub/localization';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { ConfirmDialog } from '../../../_components/confirm-dialog';
import { DASHBOARD_PATH } from '../../../_components/navigation';
import { Panel } from '../../../_components/page-header';
import { useSession } from '../../../_components/session';
import { removeMember } from '../../../_lib/members-api';

import { memberFailureMessage } from './member-messages';

// What a member who is not the owner sees: why the list is unavailable, and the way to leave.
export function LeaveAccount(): ReactNode {
  const { account, reloadAccounts, user } = useSession();

  const router = useRouter();

  const [confirming, setConfirming] = useState(false);

  const [busy, setBusy] = useState(false);

  const [error, setError] = useState<string | null>(null);

  const leave = (): void => {
    setBusy(true);

    setError(null);

    void removeMember(account.id, user.id).then(async (result) => {
      if (!result.ok) {
        setBusy(false);

        setError(memberFailureMessage(result));

        return;
      }

      await reloadAccounts();

      router.replace(DASHBOARD_PATH);
    });
  };

  return (
    <>
      <Panel title={MESSAGES.membersTitle}>
        <p className="notice">{MESSAGES.membersOwnerOnly}</p>
      </Panel>
      <Panel
        description={MESSAGES.leaveDescription}
        title={MESSAGES.leaveTitle}
      >
        <div className="form__actions">
          <button
            className="button button--danger"
            onClick={() => setConfirming(true)}
            type="button"
          >
            {MESSAGES.leaveSubmit}
          </button>
        </div>
      </Panel>
      <ConfirmDialog
        busy={busy}
        confirmLabel={MESSAGES.leaveSubmit}
        description={MESSAGES.leaveConfirm}
        error={error}
        onCancel={() => {
          setConfirming(false);

          setError(null);
        }}
        onConfirm={leave}
        open={confirming}
        title={MESSAGES.leaveTitle}
      />
    </>
  );
}
