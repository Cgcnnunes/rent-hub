'use client';

import type { Invitation, Member } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { Panel, RetryNotice } from '../../../_components';
import type { ApiResult } from '../../../_lib';
import { failureMessage, listInvitations, listMembers } from '../../../_lib';

import { useLoad } from '../../properties';

import { InvitationSection } from './invitation-section';
import { MemberList } from './member-list';

interface Data {
  invitations: Invitation[];
  members: Member[];
}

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
  const { retry, setData, state } = useLoad(accountId, () => load(accountId));

  const [announcement, setAnnouncement] = useState('');

  if (state.status === 'loading') {
    return <p role="status">{MESSAGES.loading}</p>;
  }

  if (state.status === 'failed') {
    return (
      <Panel title={MESSAGES.membersTitle}>
        <RetryNotice message={failureMessage(state.failure)} onRetry={retry} />
      </Panel>
    );
  }

  const { data } = state;

  const update = (change: Partial<Data>): void => {
    setData({ ...data, ...change });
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
