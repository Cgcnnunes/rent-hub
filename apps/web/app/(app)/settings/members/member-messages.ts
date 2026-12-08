import { MESSAGES } from '@rent-hub/localization';

import type { ApiFailure } from '../../../_lib/api';
import { VALIDATION_FAILED_CODE } from '../../../_lib/auth-api';
import {
  ALREADY_MEMBER_CODE,
  EMAIL_FIELD,
  INVITATION_PENDING_CODE,
  OWNER_CANNOT_CHANGE_CODE,
} from '../../../_lib/members-api';
import { failureMessage } from '../../../_lib/messages';

const FORBIDDEN_STATUS = 403;

export function memberFailureMessage(failure: ApiFailure): string {
  if (failure.code === ALREADY_MEMBER_CODE) return MESSAGES.inviteAlreadyMember;

  if (failure.code === INVITATION_PENDING_CODE) return MESSAGES.invitePending;

  if (failure.code === OWNER_CANNOT_CHANGE_CODE) {
    return MESSAGES.memberOwnerFixed;
  }

  if (
    failure.code === VALIDATION_FAILED_CODE &&
    failure.fields.includes(EMAIL_FIELD)
  ) {
    return MESSAGES.inviteEmailInvalid;
  }

  if (failure.status === FORBIDDEN_STATUS) return MESSAGES.membersOwnerOnly;

  return failureMessage(failure);
}
