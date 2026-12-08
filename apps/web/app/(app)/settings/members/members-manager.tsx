'use client';

import type { Invitation, Member } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';

import { Panel } from '../../../_components/page-header';
import type { ApiFailure, ApiResult } from '../../../_lib/api';
import { listInvitations, listMembers } from '../../../_lib/members-api';
import { failureMessage } from '../../../_lib/messages';

import { InvitationSection } from './invitation-section';
import { MemberList } from './member-list';

interface Data {
  invitations: Invitation[];
  members: Member[];
}

type Load =
  | { data: Data; status: 'ready' }
  | { failure: ApiFailure; status: 'failed' }
  | { status: 'loading' };

const LOADING: Load = { status: 'loading' };

async function load(accountId: string): Promise<ApiResult<Data>> {
  const [members, invitations] = await Promise.all([
    listMembers(accountId),
    listInvitations(accountId),
  ]);

  if (!members.ok) return members;

  if (!invitations.ok) return invitations;

  return {
    data: { invitations: invitations.data, members: members.data },
    ok: true,
  };
}

export function MembersManager({
  accountId,
}: {
  accountId: string;
}): ReactNode {
  const [state, setState] = useState<Load>(LOADING);

  const [attempt, setAttempt] = useState(0);

  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    let current = true;

    void load(accountId).then((result) => {
      if (!current) return;

      setState(
        result.ok
          ? { data: result.data, status: 'ready' }
          : { failure: result, status: 'failed' },
      );
    });

    return () => {
      current = false;
    };
  }, [accountId, attempt]);

  if (state.status === 'loading') {
    return <p role="status">{MESSAGES.loading}</p>;
  }

  if (state.status === 'failed') {
    return (
      <Panel title={MESSAGES.membersTitle}>
        <p className="notice notice--danger" role="alert">
          {failureMessage(state.failure)}
        </p>
        <div className="form__actions">
          <button
            className="button"
            onClick={() => {
              setState(LOADING);

              setAttempt((previous) => previous + 1);
            }}
            type="button"
          >
            {MESSAGES.retry}
          </button>
        </div>
      </Panel>
    );
  }

  const { data } = state;

  const update = (change: Partial<Data>): void => {
    setState({ data: { ...data, ...change }, status: 'ready' });
  };

  return (
    <>
      <p className="form__status" role="status">
        {announcement}
      </p>
      <Panel
        description={MESSAGES.membersDescription}
        title={MESSAGES.membersTitle}
      >
        <MemberList
          accountId={accountId}
          announce={setAnnouncement}
          members={data.members}
          onMembers={(members) => update({ members })}
        />
      </Panel>
      <Panel
        description={MESSAGES.invitationsDescription}
        title={MESSAGES.invitationsTitle}
      >
        <InvitationSection
          accountId={accountId}
          announce={setAnnouncement}
          invitations={data.invitations}
          onInvitations={(invitations) => update({ invitations })}
        />
      </Panel>
    </>
  );
}
