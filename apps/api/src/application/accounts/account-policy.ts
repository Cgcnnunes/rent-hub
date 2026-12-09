import { SecondsPerEnum } from '@rent-hub/contracts';

import type { RateLimit } from '../auth/auth-policy.ts';

const INVITATION_DAYS = 7;

const INVITATIONS_PER_ACCOUNT = 20;

const RESENDS_PER_INVITATION = 3;

export const INVITATION_SECONDS = INVITATION_DAYS * SecondsPerEnum.DAY;

export const INVITATION_ACCOUNT_LIMIT: RateLimit = {
  limit: INVITATIONS_PER_ACCOUNT,
  scope: 'invitation-account',
  windowSeconds: SecondsPerEnum.DAY,
};

export const INVITATION_RESEND_LIMIT: RateLimit = {
  limit: RESENDS_PER_INVITATION,
  scope: 'invitation-resend',
  windowSeconds: SecondsPerEnum.DAY,
};
