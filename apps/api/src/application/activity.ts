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
