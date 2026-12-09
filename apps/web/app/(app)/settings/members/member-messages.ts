import { MESSAGES } from '@rent-hub/localization';
import {
  ErrorCodeEnum,
  HttpStatusEnum,
  RequestFieldEnum,
} from '@rent-hub/contracts';

import type { ApiFailure } from '../../../_lib/api';
import { failureMessage } from '../../../_lib/messages';

export function memberFailureMessage(failure: ApiFailure): string {
  if (failure.code === ErrorCodeEnum.ALREADY_MEMBER)
    return MESSAGES.inviteAlreadyMember;

  if (failure.code === ErrorCodeEnum.INVITATION_PENDING)
    return MESSAGES.invitePending;

  if (failure.code === ErrorCodeEnum.OWNER_CANNOT_CHANGE) {
    return MESSAGES.memberOwnerFixed;
  }

  if (
    failure.code === ErrorCodeEnum.VALIDATION_FAILED &&
    failure.fields.includes(RequestFieldEnum.EMAIL)
  ) {
    return MESSAGES.inviteEmailInvalid;
  }

  if (failure.status === HttpStatusEnum.FORBIDDEN)
    return MESSAGES.membersOwnerOnly;

  return failureMessage(failure);
}
