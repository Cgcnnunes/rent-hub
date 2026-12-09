import {
  AccessLevelEnum,
  AccountRoleEnum,
  ActivityActionEnum,
  ActivityResourceEnum,
} from '@rent-hub/contracts';

import { allows, effectiveAccess, uniformAccess } from '../../domain/access.ts';
import type { Area, AreaAccess, Operation } from '../../domain/access.ts';
import type { ActivityRecord } from '../activity.ts';
import { invitationEmail } from '../auth/auth-emails.ts';
import {
  CONFIRM_CLIENT_LIMIT,
  MILLISECONDS_PER_SECOND,
} from '../auth/auth-policy.ts';
import type { RateLimit } from '../auth/auth-policy.ts';
import type { AuthenticatedUser } from '../auth/auth-service.ts';
import type {
  Clock,
  EmailSender,
  RateLimiter,
  Secrets,
} from '../auth/ports.ts';
import { createLimitChecker, retryAfterSeconds } from '../rate-limit.ts';

import {
  INVITATION_ACCOUNT_LIMIT,
  INVITATION_RESEND_LIMIT,
  INVITATION_SECONDS,
} from './account-policy.ts';
import type {
  AccessEntry,
  AccountRepository,
  InvitationRecord,
  MemberRecord,
  MembershipRecord,
} from './ports.ts';

const UNKNOWN_CLIENT = 'unknown';

export type Role = typeof AccountRoleEnum.MEMBER | typeof AccountRoleEnum.OWNER;

export type AccountErrorReason =
  | 'already_member'
  | 'challenge_invalid'
  | 'email_mismatch'
  | 'forbidden'
  | 'invitation_pending'
  | 'limited'
  | 'not_found'
  | 'owner_fixed'
  | 'self_invitation';

export class AccountError extends Error {
  readonly reason: AccountErrorReason;

  readonly retryAfterSeconds: number;

  constructor(reason: AccountErrorReason, retryAfter = 0) {
    super(reason);

    this.reason = reason;

    this.retryAfterSeconds = retryAfter;
  }
}

export interface AccountAccess {
  access: AreaAccess;
  role: Role;
}

export interface AccountSummary extends AccountAccess {
  id: string;
  name: string | null;
}

export interface AccountSettings {
  name: string | null;
}

export interface Member extends AccountAccess {
  email: string | null;
  joinedAt: string;
  userId: string;
}

export interface Invitation {
  access: AreaAccess;
  createdAt: string;
  email: string;
  expired: boolean;
  expiresAt: string;
  id: string;
}

export interface AccountDependencies {
  appOrigin: string;
  clock: Clock;
  emailSender: EmailSender;
  rateLimiter: RateLimiter;
  repository: AccountRepository;
  secrets: Secrets;
}

export interface AccountService {
  acceptInvitation(
    user: AuthenticatedUser,
    token: string,
    clientAddress: string | null,
  ): Promise<{ accountId: string }>;

  authorizeArea(
    user: AuthenticatedUser,
    accountId: string,
    area: Area,
    operation: Operation,
  ): Promise<AccountAccess>;

  getAccess(user: AuthenticatedUser, accountId: string): Promise<AccountAccess>;

  getSettings(
    user: AuthenticatedUser,
    accountId: string,
  ): Promise<AccountSettings>;

  invite(
    user: AuthenticatedUser,
    accountId: string,
    email: string,
    access: Partial<AreaAccess>,
  ): Promise<Invitation>;

  listAccounts(user: AuthenticatedUser): Promise<AccountSummary[]>;

  listInvitations(
    user: AuthenticatedUser,
    accountId: string,
  ): Promise<Invitation[]>;

  listMembers(user: AuthenticatedUser, accountId: string): Promise<Member[]>;

  removeMember(
    user: AuthenticatedUser,
    accountId: string,
    targetUserId: string,
  ): Promise<void>;

  resendInvitation(
    user: AuthenticatedUser,
    accountId: string,
    invitationId: string,
  ): Promise<Invitation>;

  revokeInvitation(
    user: AuthenticatedUser,
    accountId: string,
    invitationId: string,
  ): Promise<void>;

  updateSettings(
    user: AuthenticatedUser,
    accountId: string,
    name: string,
  ): Promise<AccountSettings>;

  updateMemberAccess(
    user: AuthenticatedUser,
    accountId: string,
    targetUserId: string,
    changes: Partial<AreaAccess>,
  ): Promise<Member>;
}

function toEntries(access: Partial<AreaAccess>): AccessEntry[] {
  return Object.entries(access).map(([area, level]) => ({ area, level }));
}

function addSeconds(date: Date, seconds: number): Date {
  return new Date(date.getTime() + seconds * MILLISECONDS_PER_SECOND);
}

export function createAccountService(
  dependencies: AccountDependencies,
): AccountService {
  const { appOrigin, clock, emailSender, rateLimiter, repository, secrets } =
    dependencies;

  const limits = createLimitChecker(rateLimiter, secrets);

  async function limit(
    rule: RateLimit,
    subject: string,
    now: Date,
  ): Promise<void> {
    if (await limits.exceeds(rule, subject, now)) {
      throw new AccountError('limited', retryAfterSeconds(rule, now));
    }
  }

  function activity(
    user: AuthenticatedUser,
    accountId: string,
    action: string,
    resource: { id: string; type: string },
    now: Date,
  ): ActivityRecord {
    return {
      accountId,
      action,
      actorUserId: user.userId,
      area: null,
      associatedArea: null,
      id: secrets.createId(),
      occurredAt: now.toISOString(),
      resourceId: resource.id,
      resourceType: resource.type,
    };
  }

  async function requireMembership(
    user: AuthenticatedUser,
    accountId: string,
  ): Promise<MembershipRecord> {
    const membership = await repository.findMembership(accountId, user.userId);

    if (!membership) throw new AccountError('not_found');

    return membership;
  }

  async function requireMember(
    user: AuthenticatedUser,
    accountId: string,
  ): Promise<Role> {
    const membership = await requireMembership(user, accountId);

    return membership.ownerUserId === user.userId
      ? AccountRoleEnum.OWNER
      : AccountRoleEnum.MEMBER;
  }

  async function requireOwnedAccount(
    user: AuthenticatedUser,
    accountId: string,
  ): Promise<MembershipRecord> {
    const membership = await requireMembership(user, accountId);

    if (membership.ownerUserId !== user.userId) {
      throw new AccountError('forbidden');
    }

    return membership;
  }

  async function requireOwner(
    user: AuthenticatedUser,
    accountId: string,
  ): Promise<void> {
    if ((await requireMember(user, accountId)) !== AccountRoleEnum.OWNER) {
      throw new AccountError('forbidden');
    }
  }

  function toMember(record: MemberRecord, ownerUserId: string): Member {
    const isOwner = record.userId === ownerUserId;

    return {
      access: effectiveAccess(isOwner, record.entries),
      email: record.email,
      joinedAt: record.joinedAt,
      role: isOwner ? AccountRoleEnum.OWNER : AccountRoleEnum.MEMBER,
      userId: record.userId,
    };
  }

  function toInvitation(record: InvitationRecord, now: Date): Invitation {
    return {
      access: effectiveAccess(false, record.entries),
      createdAt: record.createdAt,
      email: record.email,
      expired: new Date(record.expiresAt) <= now,
      expiresAt: record.expiresAt,
      id: record.id,
    };
  }

  async function requireTarget(
    accountId: string,
    ownerUserId: string,
    targetUserId: string,
  ): Promise<MemberRecord> {
    const target = await repository.findMember(accountId, targetUserId);

    if (!target) throw new AccountError('not_found');

    if (targetUserId === ownerUserId) throw new AccountError('owner_fixed');

    return target;
  }

  async function getAccess(
    user: AuthenticatedUser,
    accountId: string,
  ): Promise<AccountAccess> {
    const role = await requireMember(user, accountId);

    const member = await repository.findMember(accountId, user.userId);

    return {
      access: effectiveAccess(
        role === AccountRoleEnum.OWNER,
        member?.entries ?? [],
      ),
      role,
    };
  }

  return {
    async acceptInvitation(user, token, clientAddress) {
      const now = clock.now();

      await limit(CONFIRM_CLIENT_LIMIT, clientAddress ?? UNKNOWN_CLIENT, now);

      const tokenHash = await secrets.hashToken(token);

      const invitation = await repository.findInvitationByToken(tokenHash);

      if (!invitation || new Date(invitation.expiresAt) <= now) {
        throw new AccountError('challenge_invalid');
      }

      if (invitation.email !== user.email) {
        throw new AccountError('email_mismatch');
      }

      const accepted = await repository.acceptInvitation(
        tokenHash,
        user.userId,
        user.email,
        now.toISOString(),
        activity(
          user,
          invitation.accountId,
          ActivityActionEnum.INVITATION_ACCEPTED,
          { id: invitation.id, type: ActivityResourceEnum.INVITATION },
          now,
        ),
      );

      if (!accepted) throw new AccountError('challenge_invalid');

      return { accountId: invitation.accountId };
    },

    async authorizeArea(user, accountId, area, operation) {
      const result = await getAccess(user, accountId);

      if (!allows(result.access[area], operation)) {
        throw new AccountError('forbidden');
      }

      return result;
    },

    getAccess,

    async getSettings(user, accountId) {
      const account = await requireOwnedAccount(user, accountId);

      return { name: account.name };
    },

    async invite(user, accountId, email, access) {
      await requireOwner(user, accountId);

      if (email === user.email) throw new AccountError('self_invitation');

      if (await repository.isMemberEmail(accountId, email)) {
        throw new AccountError('already_member');
      }

      const now = clock.now();

      const existing = await repository.findInvitationByEmail(accountId, email);

      if (existing && new Date(existing.expiresAt) > now) {
        throw new AccountError('invitation_pending');
      }

      await limit(INVITATION_ACCOUNT_LIMIT, accountId, now);

      const token = secrets.createToken();

      const record: InvitationRecord = {
        accountId,
        createdAt: now.toISOString(),
        email,
        entries: toEntries({
          ...uniformAccess(AccessLevelEnum.VIEWER),
          ...access,
        }),
        expiresAt: addSeconds(now, INVITATION_SECONDS).toISOString(),
        id: secrets.createId(),
      };

      const created = await repository.createInvitation(
        {
          ...record,
          invitedByUserId: user.userId,
          replacesId: existing?.id ?? null,
          tokenHash: await secrets.hashToken(token),
        },
        activity(
          user,
          accountId,
          ActivityActionEnum.INVITATION_CREATED,
          { id: record.id, type: ActivityResourceEnum.INVITATION },
          now,
        ),
      );

      if (!created) throw new AccountError('invitation_pending');

      await emailSender.send(invitationEmail(email, appOrigin, token));

      return toInvitation(record, now);
    },

    async listAccounts(user) {
      const accounts = await repository.listAccounts(user.userId);

      return accounts.map((account) => {
        const isOwner = account.ownerUserId === user.userId;

        return {
          access: effectiveAccess(isOwner, account.entries),
          id: account.id,
          name: account.name,
          role: isOwner ? AccountRoleEnum.OWNER : AccountRoleEnum.MEMBER,
        };
      });
    },

    async listInvitations(user, accountId) {
      await requireOwner(user, accountId);

      const now = clock.now();

      const invitations = await repository.listInvitations(accountId);

      return invitations.map((invitation) => toInvitation(invitation, now));
    },

    async listMembers(user, accountId) {
      await requireOwner(user, accountId);

      const members = await repository.listMembers(accountId);

      return members.map((member) => toMember(member, user.userId));
    },

    async removeMember(user, accountId, targetUserId) {
      const role = await requireMember(user, accountId);

      if (role !== AccountRoleEnum.OWNER && targetUserId !== user.userId) {
        throw new AccountError('forbidden');
      }

      if (role === AccountRoleEnum.OWNER && targetUserId === user.userId) {
        throw new AccountError('owner_fixed');
      }

      const removed = await repository.removeMember(
        accountId,
        targetUserId,
        activity(
          user,
          accountId,
          ActivityActionEnum.MEMBER_REMOVED,
          { id: targetUserId, type: ActivityResourceEnum.MEMBER },
          clock.now(),
        ),
      );

      if (!removed) throw new AccountError('not_found');
    },

    async resendInvitation(user, accountId, invitationId) {
      await requireOwner(user, accountId);

      const invitation = await repository.findInvitation(
        accountId,
        invitationId,
      );

      if (!invitation) throw new AccountError('not_found');

      const now = clock.now();

      await limit(INVITATION_RESEND_LIMIT, invitationId, now);

      const token = secrets.createToken();

      const expiresAt = addSeconds(now, INVITATION_SECONDS).toISOString();

      await repository.renewInvitation(
        invitationId,
        await secrets.hashToken(token),
        expiresAt,
        activity(
          user,
          accountId,
          ActivityActionEnum.INVITATION_RESENT,
          { id: invitationId, type: ActivityResourceEnum.INVITATION },
          now,
        ),
      );

      await emailSender.send(
        invitationEmail(invitation.email, appOrigin, token),
      );

      return toInvitation({ ...invitation, expiresAt }, now);
    },

    async revokeInvitation(user, accountId, invitationId) {
      await requireOwner(user, accountId);

      const revoked = await repository.deleteInvitation(
        accountId,
        invitationId,
        activity(
          user,
          accountId,
          ActivityActionEnum.INVITATION_REVOKED,
          { id: invitationId, type: ActivityResourceEnum.INVITATION },
          clock.now(),
        ),
      );

      if (!revoked) throw new AccountError('not_found');
    },

    async updateSettings(user, accountId, name) {
      await requireOwnedAccount(user, accountId);

      await repository.setAccountName(
        accountId,
        name,
        activity(
          user,
          accountId,
          ActivityActionEnum.ACCOUNT_SETTINGS_CHANGED,
          { id: accountId, type: ActivityResourceEnum.ACCOUNT },
          clock.now(),
        ),
      );

      return { name };
    },

    async updateMemberAccess(user, accountId, targetUserId, changes) {
      await requireOwner(user, accountId);

      await requireTarget(accountId, user.userId, targetUserId);

      await repository.setMemberAccess(
        accountId,
        targetUserId,
        toEntries(changes),
        activity(
          user,
          accountId,
          ActivityActionEnum.MEMBER_ACCESS_CHANGED,
          { id: targetUserId, type: ActivityResourceEnum.MEMBER },
          clock.now(),
        ),
      );

      const updated = await requireTarget(accountId, user.userId, targetUserId);

      return toMember(updated, user.userId);
    },
  };
}
