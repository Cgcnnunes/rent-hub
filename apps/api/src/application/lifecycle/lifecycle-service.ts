import { AccountRoleEnum, ActivityActionEnum } from '@rent-hub/contracts';

import { AREAS, allows, allowsRecord, isArea } from '../../domain/access.ts';
import type { Area } from '../../domain/access.ts';
import {
  activityCutoff,
  isRecoverable,
  purgeDeadline,
} from '../../domain/retention.ts';
import type { AccountService } from '../accounts/account-service.ts';
import type { ActivityRecord } from '../activity.ts';
import type { AuthenticatedUser } from '../auth/auth-service.ts';
import type { Clock, Secrets } from '../auth/ports.ts';
import type { FileStorage } from '../file-storage.ts';
import type { Logger } from '../logger.ts';

import type {
  DeletedItemRecord,
  LifecycleRepository,
  ResourceKey,
} from './ports.ts';

export const PURGE_BATCH_SIZE = 25;

export const PURGE_COMPLETED_EVENT = 'api.lifecycle.purge.completed';

export const PURGE_ITEM_FAILED_EVENT = 'api.lifecycle.purge.item_failed';

const ACTIVITY_AREA: Area = 'activity';

export type LifecycleErrorReason =
  'forbidden' | 'invalid_cursor' | 'not_found' | 'parent_deleted';

export class LifecycleError extends Error {
  readonly reason: LifecycleErrorReason;

  constructor(reason: LifecycleErrorReason) {
    super(reason);

    this.reason = reason;
  }
}

export interface DeletedItem extends ResourceKey {
  area: Area;
  associatedArea: Area | null;
  deletedAt: string;
  deletedByUserId: string;
  label: string;
  parent: ResourceKey | null;
  purgeAfter: string;
}

export interface ActivityEntry {
  action: string;
  actorUserId: string | null;
  area: Area | null;
  id: string;
  occurredAt: string;
  resourceId: string;
  resourceType: string;
}

export interface ActivityPage {
  entries: ActivityEntry[];
  nextCursor: string | null;
}

export interface PurgeSummary {
  activityRemoved: number;
  failed: number;
  purged: number;
  waiting: number;
}

export interface NewDeletion extends ResourceKey {
  accountId: string;
  area: Area;
  associatedArea: Area | null;
  label: string;
  parent: ResourceKey | null;
}

export interface Deletion {
  activity: ActivityRecord;
  item: DeletedItemRecord;
}

export interface LifecycleDependencies {
  accounts: AccountService;
  clock: Clock;
  fileStorage: FileStorage;
  logger: Logger;
  repository: LifecycleRepository;
  secrets: Secrets;
}

export interface LifecycleService {
  listActivity(
    user: AuthenticatedUser,
    accountId: string,
    limit: number,
    cursor: string | null,
  ): Promise<ActivityPage>;

  listDeletedItems(
    user: AuthenticatedUser,
    accountId: string,
  ): Promise<DeletedItem[]>;

  purgeExpired(): Promise<PurgeSummary>;

  restore(
    user: AuthenticatedUser,
    accountId: string,
    key: ResourceKey,
  ): Promise<void>;
}

function itemActivity(
  item: DeletedItemRecord,
  action: string,
  actorUserId: string | null,
  id: string,
  occurredAt: string,
): ActivityRecord {
  return {
    accountId: item.accountId,
    action,
    actorUserId,
    area: item.area,
    associatedArea: item.associatedArea,
    id,
    occurredAt,
    resourceId: item.resourceId,
    resourceType: item.resourceType,
  };
}

export function newDeletion(
  input: NewDeletion,
  actorUserId: string,
  activityId: string,
  now: Date,
): Deletion {
  const item: DeletedItemRecord = {
    ...input,
    deletedAt: now.toISOString(),
    deletedByUserId: actorUserId,
    purgeAfter: purgeDeadline(now).toISOString(),
  };

  return {
    activity: itemActivity(
      item,
      ActivityActionEnum.DELETED,
      actorUserId,
      activityId,
      item.deletedAt,
    ),
    item,
  };
}

function toDeletedItem(record: DeletedItemRecord): DeletedItem[] {
  if (!isArea(record.area)) return [];

  const associated = record.associatedArea;

  return [
    {
      area: record.area,
      associatedArea:
        associated !== null && isArea(associated) ? associated : null,
      deletedAt: record.deletedAt,
      deletedByUserId: record.deletedByUserId,
      label: record.label,
      parent: record.parent,
      purgeAfter: record.purgeAfter,
      resourceId: record.resourceId,
      resourceType: record.resourceType,
    },
  ];
}

function toActivityEntry(record: ActivityRecord): ActivityEntry {
  return {
    action: record.action,
    actorUserId: record.actorUserId,
    area: record.area !== null && isArea(record.area) ? record.area : null,
    id: record.id,
    occurredAt: record.occurredAt,
    resourceId: record.resourceId,
    resourceType: record.resourceType,
  };
}

export function createLifecycleService(
  dependencies: LifecycleDependencies,
): LifecycleService {
  const { accounts, clock, fileStorage, logger, repository, secrets } =
    dependencies;

  async function purgeItem(
    item: DeletedItemRecord,
    now: string,
  ): Promise<boolean> {
    for (const key of await repository.listObjectKeys(item)) {
      await fileStorage.delete(key);
    }

    return repository.purge(
      item,
      now,
      itemActivity(
        item,
        ActivityActionEnum.PURGED,
        null,
        secrets.createId(),
        now,
      ),
    );
  }

  return {
    async listActivity(user, accountId, limit, cursor) {
      const { access, role } = await accounts.authorizeArea(
        user,
        accountId,
        ACTIVITY_AREA,
        'read',
      );

      const before =
        cursor === null
          ? null
          : await repository.findActivity(accountId, cursor);

      if (cursor !== null && before === null) {
        throw new LifecycleError('invalid_cursor');
      }

      const records = await repository.listActivity({
        accountId,
        areas: AREAS.filter((area) => allows(access[area], 'read')),
        before,
        includeAccountEntries: role === AccountRoleEnum.OWNER,
        limit: limit + 1,
      });

      const page = records.slice(0, limit);

      return {
        entries: page.map(toActivityEntry),
        nextCursor: records.length > limit ? page[page.length - 1].id : null,
      };
    },

    async listDeletedItems(user, accountId) {
      const { access } = await accounts.getAccess(user, accountId);

      const records = await repository.listDeletedItems(
        accountId,
        clock.now().toISOString(),
      );

      return records
        .filter((record) =>
          allowsRecord(access, record.area, record.associatedArea, 'read'),
        )
        .flatMap(toDeletedItem);
    },

    async purgeExpired() {
      const now = clock.now();

      const nowText = now.toISOString();

      const summary: PurgeSummary = {
        activityRemoved: 0,
        failed: 0,
        purged: 0,
        waiting: 0,
      };

      for (const item of await repository.listExpired(
        nowText,
        PURGE_BATCH_SIZE,
      )) {
        try {
          if (await purgeItem(item, nowText)) summary.purged += 1;
          else summary.waiting += 1;
        } catch {
          summary.failed += 1;

          logger.error(PURGE_ITEM_FAILED_EVENT);
        }
      }

      summary.activityRemoved = await repository.deleteActivityBefore(
        activityCutoff(now).toISOString(),
      );

      logger.info(PURGE_COMPLETED_EVENT);

      return summary;
    },

    async restore(user, accountId, key) {
      const { access } = await accounts.getAccess(user, accountId);

      const item = await repository.findDeletedItem(accountId, key);

      const now = clock.now();

      if (
        !item ||
        !isRecoverable(item.purgeAfter, now) ||
        !allowsRecord(access, item.area, item.associatedArea, 'read')
      ) {
        throw new LifecycleError('not_found');
      }

      if (!allowsRecord(access, item.area, item.associatedArea, 'write')) {
        throw new LifecycleError('forbidden');
      }

      if (
        item.parent &&
        (await repository.findDeletedItem(accountId, item.parent))
      ) {
        throw new LifecycleError('parent_deleted');
      }

      const restored = await repository.restore(
        item,
        now.toISOString(),
        itemActivity(
          item,
          ActivityActionEnum.RESTORED,
          user.userId,
          secrets.createId(),
          now.toISOString(),
        ),
      );

      if (!restored) throw new LifecycleError('not_found');
    },
  };
}
