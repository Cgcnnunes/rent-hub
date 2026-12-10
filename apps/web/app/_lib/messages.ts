import type { AccessLevel, AccountSummary, Area } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import { ErrorCodeEnum } from '@rent-hub/contracts';

import type { ApiFailure } from './api';
import { ClientErrorCodeEnum } from './api';

export const AREA_LABELS: Record<Area, string> = {
  activity: MESSAGES.areaActivity,
  contracts: MESSAGES.areaContracts,
  documents: MESSAGES.areaDocuments,
  expenses: MESSAGES.areaExpenses,
  maintenance: MESSAGES.areaMaintenance,
  notifications: MESSAGES.areaNotifications,
  payments: MESSAGES.areaPayments,
  properties: MESSAGES.areaProperties,
  tenants: MESSAGES.areaTenants,
};

export const LEVEL_LABELS: Record<AccessLevel, string> = {
  editor: MESSAGES.accessEditor,
  no_access: MESSAGES.accessNoAccess,
  viewer: MESSAGES.accessViewer,
};

export const ROLE_LABELS: Record<AccountSummary['role'], string> = {
  member: MESSAGES.roleMember,
  owner: MESSAGES.roleOwner,
};

export function accountName(account: AccountSummary): string {
  return account.name ?? MESSAGES.accountFallbackName;
}

export function failureMessage(failure: ApiFailure): string {
  if (failure.code === ClientErrorCodeEnum.NETWORK_ERROR)
    return MESSAGES.errorNetwork;

  if (failure.code === ErrorCodeEnum.RATE_LIMITED)
    return MESSAGES.errorRateLimited;

  return MESSAGES.errorGeneric;
}

// An area message for the failure code; with field messages, a validation failure names the first field it knows.
export function areaFailureMessage(
  failure: ApiFailure,
  failureMessages: Record<string, string>,
  fieldMessages?: Record<string, string>,
): string {
  if (fieldMessages && failure.code === ErrorCodeEnum.VALIDATION_FAILED) {
    const field = failure.fields.find((name) => name in fieldMessages);

    return field ? fieldMessages[field] : MESSAGES.portfolioFieldsInvalid;
  }

  return failureMessages[failure.code] ?? failureMessage(failure);
}
