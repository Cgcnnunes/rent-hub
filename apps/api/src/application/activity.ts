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
