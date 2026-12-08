import type { ActivityRecord } from '../activity.ts';

export interface ResourceKey {
  resourceId: string;
  resourceType: string;
}

export interface DeletedItemRecord extends ResourceKey {
  accountId: string;
  area: string;
  associatedArea: string | null;
  deletedAt: string;
  deletedByUserId: string;
  label: string;
  parent: ResourceKey | null;
  purgeAfter: string;
}

export interface ActivityQuery {
  accountId: string;
  areas: string[];
  before: ActivityRecord | null;
  includeAccountEntries: boolean;
  limit: number;
}

export interface LifecycleRepository {
  deleteActivityBefore(cutoff: string): Promise<number>;

  findActivity(accountId: string, id: string): Promise<ActivityRecord | null>;

  findDeletedItem(
    accountId: string,
    key: ResourceKey,
  ): Promise<DeletedItemRecord | null>;

  listActivity(query: ActivityQuery): Promise<ActivityRecord[]>;

  listDeletedItems(
    accountId: string,
    now: string,
  ): Promise<DeletedItemRecord[]>;

  listExpired(now: string, limit: number): Promise<DeletedItemRecord[]>;

  listObjectKeys(item: DeletedItemRecord): Promise<string[]>;

  purge(
    item: DeletedItemRecord,
    now: string,
    activity: ActivityRecord,
  ): Promise<boolean>;

  restore(
    item: DeletedItemRecord,
    now: string,
    activity: ActivityRecord,
  ): Promise<boolean>;
}
