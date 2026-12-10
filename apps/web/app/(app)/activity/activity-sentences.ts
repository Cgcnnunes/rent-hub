import { ACTIVITY_ACTIONS, ACTIVITY_RESOURCES } from '@rent-hub/contracts';
import type {
  ActivityAction,
  ActivityEntry,
  ActivityResource,
} from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';

import { AREA_LABELS, oneOf } from '../../_lib';

// What was done; a verb also names the kind of record it was done to.
interface ActionWords {
  verb: boolean;
  words: string;
}

function verb(words: string): ActionWords {
  return { verb: true, words };
}

function phrase(words: string): ActionWords {
  return { verb: false, words };
}

const ACTIONS: Record<ActivityAction, ActionWords> = {
  account_settings_changed: phrase(
    MESSAGES.activityActionAccountSettingsChanged,
  ),
  archived: verb(MESSAGES.activityActionArchived),
  cancelled: verb(MESSAGES.activityActionCancelled),
  created: verb(MESSAGES.activityActionCreated),
  deleted: verb(MESSAGES.activityActionDeleted),
  early_end_removed: phrase(MESSAGES.activityActionEarlyEndRemoved),
  ended_early: phrase(MESSAGES.activityActionEndedEarly),
  expense_linked: phrase(MESSAGES.activityActionExpenseLinked),
  expense_unlinked: phrase(MESSAGES.activityActionExpenseUnlinked),
  invitation_accepted: phrase(MESSAGES.activityActionInvitationAccepted),
  invitation_created: phrase(MESSAGES.activityActionInvitationCreated),
  invitation_resent: phrase(MESSAGES.activityActionInvitationResent),
  invitation_revoked: phrase(MESSAGES.activityActionInvitationRevoked),
  member_access_changed: phrase(MESSAGES.activityActionMemberAccessChanged),
  member_removed: phrase(MESSAGES.activityActionMemberRemoved),
  non_renewal_recorded: phrase(MESSAGES.activityActionNonRenewalRecorded),
  non_renewal_removed: phrase(MESSAGES.activityActionNonRenewalRemoved),
  purged: verb(MESSAGES.activityActionPurged),
  reduction_added: phrase(MESSAGES.activityActionReductionAdded),
  reduction_changed: phrase(MESSAGES.activityActionReductionChanged),
  reduction_removed: phrase(MESSAGES.activityActionReductionRemoved),
  renewal_confirmed: phrase(MESSAGES.activityActionRenewalConfirmed),
  renewal_undone: phrase(MESSAGES.activityActionRenewalUndone),
  rent_change_applied: phrase(MESSAGES.activityActionRentChangeApplied),
  rent_generated: phrase(MESSAGES.activityActionRentGenerated),
  rent_period_reenabled: phrase(MESSAGES.activityActionRentPeriodReenabled),
  rent_schedule_changed: phrase(MESSAGES.activityActionRentScheduleChanged),
  restored: verb(MESSAGES.activityActionRestored),
  returned_to_draft: phrase(MESSAGES.activityActionReturnedToDraft),
  signed: phrase(MESSAGES.activityActionSigned),
  tenant_linked: phrase(MESSAGES.activityActionTenantLinked),
  tenant_unlinked: phrase(MESSAGES.activityActionTenantUnlinked),
  unarchived: verb(MESSAGES.activityActionUnarchived),
  updated: verb(MESSAGES.activityActionUpdated),
};

const RESOURCES: Record<ActivityResource, string> = {
  account: MESSAGES.activityResourceAccount,
  contract: MESSAGES.activityResourceContract,
  deposit_movement: MESSAGES.activityResourceDepositMovement,
  document: MESSAGES.activityResourceDocument,
  expected_rent: MESSAGES.activityResourceExpectedRent,
  expense: MESSAGES.activityResourceExpense,
  invitation: MESSAGES.activityResourceInvitation,
  maintenance: MESSAGES.activityResourceMaintenance,
  member: MESSAGES.activityResourceMember,
  property: MESSAGES.activityResourceProperty,
  rent_change: MESSAGES.activityResourceRentChange,
  rent_receipt: MESSAGES.activityResourceRentReceipt,
  room: MESSAGES.activityResourceRoom,
  tenant: MESSAGES.activityResourceTenant,
};

function actorOf(entry: ActivityEntry, userId: string): string {
  if (entry.actorUserId === null) return MESSAGES.activityActorAutomatic;

  return entry.actorUserId === userId
    ? MESSAGES.activityActorYou
    : MESSAGES.activityActorOther;
}

function doneOf(entry: ActivityEntry): string {
  const action = oneOf(ACTIVITY_ACTIONS, entry.action);

  const kind = oneOf(ACTIVITY_RESOURCES, entry.resourceType);

  const resource = kind ? RESOURCES[kind] : MESSAGES.activityResourceOther;

  if (!action) return MESSAGES.activityUnknown;

  const { verb: needsResource, words } = ACTIONS[action];

  return needsResource ? `${words} ${resource}` : words;
}

// The entry in one sentence: "Você registou um recebimento de renda."
export function activitySentence(entry: ActivityEntry, userId: string): string {
  return `${actorOf(entry, userId)} ${doneOf(entry)}.`;
}

// The area an entry belongs to; account administration has none.
export function activityArea(entry: ActivityEntry): string {
  return entry.area === null
    ? MESSAGES.activityAccountArea
    : AREA_LABELS[entry.area];
}
