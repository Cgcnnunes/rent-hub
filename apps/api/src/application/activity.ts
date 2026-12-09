export const DELETED_ACTION = 'deleted';

export const RESTORED_ACTION = 'restored';

export const PURGED_ACTION = 'purged';

export const INVITATION_CREATED_ACTION = 'invitation_created';

export const INVITATION_RESENT_ACTION = 'invitation_resent';

export const INVITATION_REVOKED_ACTION = 'invitation_revoked';

export const INVITATION_ACCEPTED_ACTION = 'invitation_accepted';

export const MEMBER_ACCESS_CHANGED_ACTION = 'member_access_changed';

export const MEMBER_REMOVED_ACTION = 'member_removed';

export const ACCOUNT_SETTINGS_CHANGED_ACTION = 'account_settings_changed';

export const ACCOUNT_RESOURCE = 'account';

export const INVITATION_RESOURCE = 'invitation';

export const MEMBER_RESOURCE = 'member';

export interface ActivityRecord {
  accountId: string;
  action: string;
  actorUserId: string | null;
  area: string | null;
  associatedArea: string | null;
  id: string;
  occurredAt: string;
  resourceId: string;
  resourceType: string;
}

export const CREATED_ACTION = 'created';

export const UPDATED_ACTION = 'updated';

export const ARCHIVED_ACTION = 'archived';

export const UNARCHIVED_ACTION = 'unarchived';

export const TENANT_LINKED_ACTION = 'tenant_linked';

export const TENANT_UNLINKED_ACTION = 'tenant_unlinked';

export const PROPERTY_RESOURCE = 'property';

export const ROOM_RESOURCE = 'room';

export const TENANT_RESOURCE = 'tenant';

export const CONTRACT_RESOURCE = 'contract';

export const SIGNED_ACTION = 'signed';

export const RETURNED_TO_DRAFT_ACTION = 'returned_to_draft';

export const CANCELLED_ACTION = 'cancelled';

export const ENDED_EARLY_ACTION = 'ended_early';

export const EARLY_END_REMOVED_ACTION = 'early_end_removed';

export const RENEWAL_CONFIRMED_ACTION = 'renewal_confirmed';

export const RENEWAL_UNDONE_ACTION = 'renewal_undone';

export const NON_RENEWAL_RECORDED_ACTION = 'non_renewal_recorded';

export const NON_RENEWAL_REMOVED_ACTION = 'non_renewal_removed';

export const EXPECTED_RENT_RESOURCE = 'expected_rent';

export const RENT_RECEIPT_RESOURCE = 'rent_receipt';

export const DEPOSIT_MOVEMENT_RESOURCE = 'deposit_movement';

export const RENT_CHANGE_RESOURCE = 'rent_change';

export const RENT_CHANGE_APPLIED_ACTION = 'rent_change_applied';

export const REDUCTION_ADDED_ACTION = 'reduction_added';

export const REDUCTION_CHANGED_ACTION = 'reduction_changed';

export const REDUCTION_REMOVED_ACTION = 'reduction_removed';

export const RENT_PERIOD_REENABLED_ACTION = 'rent_period_reenabled';

export const RENT_GENERATED_ACTION = 'rent_generated';

export const RENT_SCHEDULE_CHANGED_ACTION = 'rent_schedule_changed';

export const DOCUMENT_RESOURCE = 'document';

export const EXPENSE_RESOURCE = 'expense';

export const MAINTENANCE_RESOURCE = 'maintenance';

export const EXPENSE_LINKED_ACTION = 'expense_linked';

export const EXPENSE_UNLINKED_ACTION = 'expense_unlinked';
