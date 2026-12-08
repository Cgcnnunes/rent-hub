import type { ActivityRecord } from '../activity.ts';

export interface AccessEntry {
  area: string;
  level: string;
}

export interface MembershipRecord {
  name: string | null;
  ownerUserId: string;
}

export interface AccountSummaryRecord {
  entries: AccessEntry[];
  id: string;
  name: string | null;
  ownerUserId: string;
}

export interface MemberRecord {
  email: string | null;
  entries: AccessEntry[];
  joinedAt: string;
  userId: string;
}

export interface InvitationRecord {
  accountId: string;
  createdAt: string;
  email: string;
  entries: AccessEntry[];
  expiresAt: string;
  id: string;
}

export interface NewInvitation {
  accountId: string;
  createdAt: string;
  email: string;
  entries: AccessEntry[];
  expiresAt: string;
  id: string;
  invitedByUserId: string;
  replacesId: string | null;
  tokenHash: string;
}

export interface AccountRepository {
  acceptInvitation(
    tokenHash: string,
    userId: string,
    email: string,
    now: string,
    activity: ActivityRecord,
  ): Promise<boolean>;

  createInvitation(
    invitation: NewInvitation,
    activity: ActivityRecord,
  ): Promise<boolean>;

  deleteInvitation(
    accountId: string,
    id: string,
    activity: ActivityRecord,
  ): Promise<boolean>;

  findInvitation(
    accountId: string,
    id: string,
  ): Promise<InvitationRecord | null>;

  findInvitationByEmail(
    accountId: string,
    email: string,
  ): Promise<InvitationRecord | null>;

  findInvitationByToken(tokenHash: string): Promise<InvitationRecord | null>;

  findMember(accountId: string, userId: string): Promise<MemberRecord | null>;

  findMembership(
    accountId: string,
    userId: string,
  ): Promise<MembershipRecord | null>;

  isMemberEmail(accountId: string, email: string): Promise<boolean>;

  listAccounts(userId: string): Promise<AccountSummaryRecord[]>;

  listInvitations(accountId: string): Promise<InvitationRecord[]>;

  listMembers(accountId: string): Promise<MemberRecord[]>;

  removeMember(
    accountId: string,
    userId: string,
    activity: ActivityRecord,
  ): Promise<boolean>;

  renewInvitation(
    id: string,
    tokenHash: string,
    expiresAt: string,
    activity: ActivityRecord,
  ): Promise<void>;

  setAccountName(
    accountId: string,
    name: string,
    activity: ActivityRecord,
  ): Promise<void>;

  setMemberAccess(
    accountId: string,
    userId: string,
    entries: AccessEntry[],
    activity: ActivityRecord,
  ): Promise<void>;
}
