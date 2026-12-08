'use client';

import type { ReactNode } from 'react';

import { useSession } from '../../../_components/session';

import { LeaveAccount } from './leave-account';
import { MembersManager } from './members-manager';

export function Members(): ReactNode {
  const { account } = useSession();

  return account.role === 'owner' ? (
    <MembersManager accountId={account.id} key={account.id} />
  ) : (
    <LeaveAccount key={account.id} />
  );
}
