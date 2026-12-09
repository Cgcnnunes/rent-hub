import type {
  Property,
  PropertyDetail,
  PropertyFields,
  Room,
  Tenant,
  TenantFields,
} from '@rent-hub/contracts';
import {
  ActivityActionEnum,
  ActivityResourceEnum,
  AreaEnum,
} from '@rent-hub/contracts';

import { allows } from '../../domain/access.ts';
import type { Area, Operation } from '../../domain/access.ts';
import { archiveBlock, deletionBlock } from '../../domain/portfolio.ts';
import type { BlockReason, Blocks } from '../../domain/portfolio.ts';
import type { AccountService } from '../accounts/account-service.ts';
import type { ActivityRecord } from '../activity.ts';
import type { AuthenticatedUser } from '../auth/auth-service.ts';
import type { Clock, Secrets } from '../auth/ports.ts';
import { newDeletion } from '../lifecycle/lifecycle-service.ts';

import type {
  PortfolioGuards,
  PortfolioRepository,
  PortfolioTable,
  PropertyRecord,
  PropertyTenantLink,
  RecordTimes,
  RoomRecord,
  TenantRecord,
} from './ports.ts';

type Requirement = [area: Area, operation: Operation];

const READ_PROPERTIES: Requirement = [AreaEnum.PROPERTIES, 'read'];

const WRITE_PROPERTIES: Requirement = [AreaEnum.PROPERTIES, 'write'];

const READ_TENANTS: Requirement = [AreaEnum.TENANTS, 'read'];

const WRITE_TENANTS: Requirement = [AreaEnum.TENANTS, 'write'];

export type PortfolioErrorReason =
  BlockReason | 'archived' | 'duplicate_room' | 'forbidden' | 'not_found';

export class PortfolioError extends Error {
  readonly reason: PortfolioErrorReason;

  constructor(reason: PortfolioErrorReason) {
    super(reason);

    this.reason = reason;
  }
}

export type NewPropertyTenant = { fields: TenantFields } | { tenantId: string };

export interface PortfolioDependencies {
  accounts: AccountService;
  clock: Clock;
  guards: PortfolioGuards;
  repository: PortfolioRepository;
  secrets: Secrets;
}

export interface PortfolioService {
  addPropertyTenant(
    user: AuthenticatedUser,
    accountId: string,
    propertyId: string,
    tenant: NewPropertyTenant,
  ): Promise<Tenant>;

  createProperty(
    user: AuthenticatedUser,
    accountId: string,
    fields: PropertyFields,
  ): Promise<PropertyDetail>;

  createRoom(
    user: AuthenticatedUser,
    accountId: string,
    propertyId: string,
    name: string,
  ): Promise<Room>;

  createTenant(
    user: AuthenticatedUser,
    accountId: string,
    fields: TenantFields,
  ): Promise<Tenant>;

  deleteProperty(
    user: AuthenticatedUser,
    accountId: string,
    propertyId: string,
  ): Promise<void>;

  deleteRoom(
    user: AuthenticatedUser,
    accountId: string,
    propertyId: string,
    roomId: string,
  ): Promise<void>;

  deleteTenant(
    user: AuthenticatedUser,
    accountId: string,
    tenantId: string,
  ): Promise<void>;

  getProperty(
    user: AuthenticatedUser,
    accountId: string,
    propertyId: string,
  ): Promise<PropertyDetail>;

  getTenant(
    user: AuthenticatedUser,
    accountId: string,
    tenantId: string,
  ): Promise<Tenant>;

  listProperties(
    user: AuthenticatedUser,
    accountId: string,
    archived: boolean,
  ): Promise<Property[]>;

  listPropertyTenants(
    user: AuthenticatedUser,
    accountId: string,
    propertyId: string,
  ): Promise<Tenant[]>;

  listTenants(
    user: AuthenticatedUser,
    accountId: string,
    archived: boolean,
  ): Promise<Tenant[]>;

  removePropertyTenant(
    user: AuthenticatedUser,
    accountId: string,
    propertyId: string,
    tenantId: string,
  ): Promise<void>;

  renameRoom(
    user: AuthenticatedUser,
    accountId: string,
    propertyId: string,
    roomId: string,
    name: string,
  ): Promise<Room>;

  setPropertyArchived(
    user: AuthenticatedUser,
    accountId: string,
    propertyId: string,
    archived: boolean,
  ): Promise<PropertyDetail>;

  setRoomArchived(
    user: AuthenticatedUser,
    accountId: string,
    propertyId: string,
    roomId: string,
    archived: boolean,
  ): Promise<Room>;

  setTenantArchived(
    user: AuthenticatedUser,
    accountId: string,
    tenantId: string,
    archived: boolean,
  ): Promise<Tenant>;

  updateProperty(
    user: AuthenticatedUser,
    accountId: string,
    propertyId: string,
    changes: Partial<PropertyFields>,
  ): Promise<PropertyDetail>;

  updateTenant(
    user: AuthenticatedUser,
    accountId: string,
    tenantId: string,
    changes: Partial<TenantFields>,
  ): Promise<Tenant>;
}

function toProperty(record: PropertyRecord): Property {
  return {
    address: record.address,
    archivedAt: record.archivedAt,
    areaSquareMeters: record.areaSquareMeters,
    bedrooms: record.bedrooms,
    buildingNumber: record.buildingNumber,
    createdAt: record.createdAt,
    floorDoor: record.floorDoor,
    id: record.id,
    locality: record.locality,
    name: record.name,
    notes: record.notes,
    postalCode: record.postalCode,
    roomCount: record.roomCount,
    type: record.type,
    updatedAt: record.updatedAt,
  };
}

function toRoom(record: RoomRecord): Room {
  return {
    archivedAt: record.archivedAt,
    createdAt: record.createdAt,
    id: record.id,
    name: record.name,
    propertyId: record.propertyId,
    updatedAt: record.updatedAt,
  };
}

function toTenant(record: TenantRecord): Tenant {
  return {
    archivedAt: record.archivedAt,
    createdAt: record.createdAt,
    email: record.email,
    id: record.id,
    name: record.name,
    nif: record.nif,
    phone: record.phone,
    updatedAt: record.updatedAt,
  };
}

function sameName(first: string, second: string): boolean {
  return first.toLowerCase() === second.toLowerCase();
}

export function createPortfolioService(
  dependencies: PortfolioDependencies,
): PortfolioService {
  const { accounts, clock, guards, repository, secrets } = dependencies;

  async function authorize(
    user: AuthenticatedUser,
    accountId: string,
    requirements: Requirement[],
  ): Promise<void> {
    const { access } = await accounts.getAccess(user, accountId);

    for (const [area, operation] of requirements) {
      if (!allows(access[area], operation)) {
        throw new PortfolioError('forbidden');
      }
    }
  }

  function activity(
    user: AuthenticatedUser,
    accountId: string,
    action: string,
    area: Area,
    resourceType: string,
    resourceId: string,
    now: string,
  ): ActivityRecord {
    return {
      accountId,
      action,
      actorUserId: user.userId,
      area,
      associatedArea: null,
      id: secrets.createId(),
      occurredAt: now,
      resourceId,
      resourceType,
    };
  }

  function newTimes(accountId: string, now: string): RecordTimes {
    return {
      accountId,
      archivedAt: null,
      createdAt: now,
      id: secrets.createId(),
      updatedAt: now,
    };
  }

  function requireActive(record: RecordTimes): void {
    if (record.archivedAt !== null) throw new PortfolioError('archived');
  }

  function requireChanged(changed: boolean): void {
    if (!changed) throw new PortfolioError('not_found');
  }

  async function property(
    accountId: string,
    propertyId: string,
  ): Promise<PropertyRecord> {
    const record = await repository.findProperty(accountId, propertyId);

    if (!record) throw new PortfolioError('not_found');

    return record;
  }

  async function activeProperty(
    accountId: string,
    propertyId: string,
  ): Promise<PropertyRecord> {
    const record = await property(accountId, propertyId);

    requireActive(record);

    return record;
  }

  async function room(
    accountId: string,
    propertyId: string,
    roomId: string,
  ): Promise<RoomRecord> {
    const record = await repository.findRoom(accountId, propertyId, roomId);

    if (!record) throw new PortfolioError('not_found');

    return record;
  }

  async function tenant(
    accountId: string,
    tenantId: string,
  ): Promise<TenantRecord> {
    const record = await repository.findTenant(accountId, tenantId);

    if (!record) throw new PortfolioError('not_found');

    return record;
  }

  async function detail(record: PropertyRecord): Promise<PropertyDetail> {
    const rooms = await repository.listRooms(record.accountId, record.id);

    return { ...toProperty(record), rooms: rooms.map(toRoom) };
  }

  async function requireFreeRoomName(
    accountId: string,
    propertyId: string,
    name: string,
    exceptRoomId: string | null,
  ): Promise<void> {
    const rooms = await repository.listRooms(accountId, propertyId);

    if (
      rooms.some(
        (other) => other.id !== exceptRoomId && sameName(other.name, name),
      )
    ) {
      throw new PortfolioError('duplicate_room');
    }
  }

  async function archive(
    user: AuthenticatedUser,
    record: RecordTimes,
    table: PortfolioTable,
    area: Area,
    resourceType: string,
    archived: boolean,
    blocks: () => Promise<Blocks>,
  ): Promise<boolean> {
    if ((record.archivedAt !== null) === archived) return false;

    if (archived) {
      const reason = archiveBlock(await blocks());

      if (reason) throw new PortfolioError(reason);
    }

    const now = clock.now().toISOString();

    requireChanged(
      await repository.setArchived(
        {
          accountId: record.accountId,
          archivedAt: archived ? now : null,
          id: record.id,
          table,
          updatedAt: now,
        },
        activity(
          user,
          record.accountId,
          archived
            ? ActivityActionEnum.ARCHIVED
            : ActivityActionEnum.UNARCHIVED,
          area,
          resourceType,
          record.id,
          now,
        ),
      ),
    );

    return true;
  }

  async function remove(
    user: AuthenticatedUser,
    record: RecordTimes,
    table: PortfolioTable,
    area: Area,
    resourceType: string,
    label: string,
    parentPropertyId: string | null,
    blocks: Blocks,
  ): Promise<void> {
    requireActive(record);

    const reason = deletionBlock(blocks);

    if (reason) throw new PortfolioError(reason);

    requireChanged(
      await repository.softDelete(
        table,
        newDeletion(
          {
            accountId: record.accountId,
            area,
            associatedArea: null,
            label,
            parent:
              parentPropertyId === null
                ? null
                : {
                    resourceId: parentPropertyId,
                    resourceType: ActivityResourceEnum.PROPERTY,
                  },
            resourceId: record.id,
            resourceType,
          },
          user.userId,
          secrets.createId(),
          clock.now(),
        ),
      ),
    );
  }

  return {
    async addPropertyTenant(user, accountId, propertyId, input) {
      await authorize(user, accountId, [READ_PROPERTIES, WRITE_TENANTS]);

      await activeProperty(accountId, propertyId);

      const now = clock.now().toISOString();

      const linked = (): ActivityRecord =>
        activity(
          user,
          accountId,
          ActivityActionEnum.TENANT_LINKED,
          AreaEnum.PROPERTIES,
          ActivityResourceEnum.PROPERTY,
          propertyId,
          now,
        );

      if ('tenantId' in input) {
        const existing = await tenant(accountId, input.tenantId);

        requireActive(existing);

        const link: PropertyTenantLink = {
          accountId,
          createdAt: now,
          propertyId,
          tenantId: existing.id,
        };

        if (!(await repository.isLinked(link))) {
          await repository.link(link, linked());
        }

        return toTenant(existing);
      }

      const record: TenantRecord = {
        ...newTimes(accountId, now),
        ...input.fields,
      };

      requireChanged(
        await repository.insertTenant(
          record,
          [
            activity(
              user,
              accountId,
              ActivityActionEnum.CREATED,
              AreaEnum.TENANTS,
              ActivityResourceEnum.TENANT,
              record.id,
              now,
            ),
            linked(),
          ],
          { accountId, createdAt: now, propertyId, tenantId: record.id },
        ),
      );

      return toTenant(record);
    },

    async createProperty(user, accountId, fields) {
      await authorize(user, accountId, [WRITE_PROPERTIES]);

      const now = clock.now().toISOString();

      const record: PropertyRecord = {
        ...newTimes(accountId, now),
        ...fields,
        roomCount: 0,
      };

      await repository.insertProperty(
        record,
        activity(
          user,
          accountId,
          ActivityActionEnum.CREATED,
          AreaEnum.PROPERTIES,
          ActivityResourceEnum.PROPERTY,
          record.id,
          now,
        ),
      );

      return { ...toProperty(record), rooms: [] };
    },

    async createRoom(user, accountId, propertyId, name) {
      await authorize(user, accountId, [WRITE_PROPERTIES]);

      await activeProperty(accountId, propertyId);

      await requireFreeRoomName(accountId, propertyId, name, null);

      const now = clock.now().toISOString();

      const record: RoomRecord = {
        ...newTimes(accountId, now),
        name,
        propertyId,
      };

      requireChanged(
        await repository.insertRoom(
          record,
          activity(
            user,
            accountId,
            ActivityActionEnum.CREATED,
            AreaEnum.PROPERTIES,
            ActivityResourceEnum.ROOM,
            record.id,
            now,
          ),
        ),
      );

      return toRoom(record);
    },

    async createTenant(user, accountId, fields) {
      await authorize(user, accountId, [WRITE_TENANTS]);

      const now = clock.now().toISOString();

      const record: TenantRecord = { ...newTimes(accountId, now), ...fields };

      await repository.insertTenant(
        record,
        [
          activity(
            user,
            accountId,
            ActivityActionEnum.CREATED,
            AreaEnum.TENANTS,
            ActivityResourceEnum.TENANT,
            record.id,
            now,
          ),
        ],
        null,
      );

      return toTenant(record);
    },

    async deleteProperty(user, accountId, propertyId) {
      await authorize(user, accountId, [WRITE_PROPERTIES]);

      const record = await property(accountId, propertyId);

      await remove(
        user,
        record,
        'property',
        AreaEnum.PROPERTIES,
        ActivityResourceEnum.PROPERTY,
        record.name,
        null,
        await guards.propertyBlocks(accountId, propertyId),
      );
    },

    async deleteRoom(user, accountId, propertyId, roomId) {
      await authorize(user, accountId, [WRITE_PROPERTIES]);

      await activeProperty(accountId, propertyId);

      const record = await room(accountId, propertyId, roomId);

      await remove(
        user,
        record,
        'room',
        AreaEnum.PROPERTIES,
        ActivityResourceEnum.ROOM,
        record.name,
        propertyId,
        await guards.roomBlocks(accountId, roomId),
      );
    },

    async deleteTenant(user, accountId, tenantId) {
      await authorize(user, accountId, [WRITE_TENANTS]);

      const record = await tenant(accountId, tenantId);

      await remove(
        user,
        record,
        'tenant',
        AreaEnum.TENANTS,
        ActivityResourceEnum.TENANT,
        record.name,
        null,
        await guards.tenantBlocks(accountId, tenantId),
      );
    },

    async getProperty(user, accountId, propertyId) {
      await authorize(user, accountId, [READ_PROPERTIES]);

      return detail(await property(accountId, propertyId));
    },

    async getTenant(user, accountId, tenantId) {
      await authorize(user, accountId, [READ_TENANTS]);

      return toTenant(await tenant(accountId, tenantId));
    },

    async listProperties(user, accountId, archived) {
      await authorize(user, accountId, [READ_PROPERTIES]);

      const records = await repository.listProperties(accountId, archived);

      return records.map(toProperty);
    },

    async listPropertyTenants(user, accountId, propertyId) {
      await authorize(user, accountId, [READ_PROPERTIES, READ_TENANTS]);

      await property(accountId, propertyId);

      const records = await repository.listPropertyTenants(
        accountId,
        propertyId,
      );

      return records.map(toTenant);
    },

    async listTenants(user, accountId, archived) {
      await authorize(user, accountId, [READ_TENANTS]);

      const records = await repository.listTenants(accountId, archived);

      return records.map(toTenant);
    },

    async removePropertyTenant(user, accountId, propertyId, tenantId) {
      await authorize(user, accountId, [READ_PROPERTIES, WRITE_TENANTS]);

      await activeProperty(accountId, propertyId);

      const reason = deletionBlock(
        await guards.linkBlocks(accountId, propertyId, tenantId),
      );

      if (reason) throw new PortfolioError(reason);

      const now = clock.now().toISOString();

      requireChanged(
        await repository.unlink(
          { accountId, createdAt: now, propertyId, tenantId },
          activity(
            user,
            accountId,
            ActivityActionEnum.TENANT_UNLINKED,
            AreaEnum.PROPERTIES,
            ActivityResourceEnum.PROPERTY,
            propertyId,
            now,
          ),
        ),
      );
    },

    async renameRoom(user, accountId, propertyId, roomId, name) {
      await authorize(user, accountId, [WRITE_PROPERTIES]);

      await activeProperty(accountId, propertyId);

      const record = await room(accountId, propertyId, roomId);

      requireActive(record);

      await requireFreeRoomName(accountId, propertyId, name, roomId);

      const now = clock.now().toISOString();

      const renamed: RoomRecord = { ...record, name, updatedAt: now };

      requireChanged(
        await repository.updateRoom(
          renamed,
          activity(
            user,
            accountId,
            ActivityActionEnum.UPDATED,
            AreaEnum.PROPERTIES,
            ActivityResourceEnum.ROOM,
            roomId,
            now,
          ),
        ),
      );

      return toRoom(renamed);
    },

    async setPropertyArchived(user, accountId, propertyId, archived) {
      await authorize(user, accountId, [WRITE_PROPERTIES]);

      const record = await property(accountId, propertyId);

      const changed = await archive(
        user,
        record,
        'property',
        AreaEnum.PROPERTIES,
        ActivityResourceEnum.PROPERTY,
        archived,
        () => guards.propertyBlocks(accountId, propertyId),
      );

      return detail(changed ? await property(accountId, propertyId) : record);
    },

    async setRoomArchived(user, accountId, propertyId, roomId, archived) {
      await authorize(user, accountId, [WRITE_PROPERTIES]);

      await activeProperty(accountId, propertyId);

      const record = await room(accountId, propertyId, roomId);

      const changed = await archive(
        user,
        record,
        'room',
        AreaEnum.PROPERTIES,
        ActivityResourceEnum.ROOM,
        archived,
        () => guards.roomBlocks(accountId, roomId),
      );

      return toRoom(
        changed ? await room(accountId, propertyId, roomId) : record,
      );
    },

    async setTenantArchived(user, accountId, tenantId, archived) {
      await authorize(user, accountId, [WRITE_TENANTS]);

      const record = await tenant(accountId, tenantId);

      const changed = await archive(
        user,
        record,
        'tenant',
        AreaEnum.TENANTS,
        ActivityResourceEnum.TENANT,
        archived,
        () => guards.tenantBlocks(accountId, tenantId),
      );

      return toTenant(changed ? await tenant(accountId, tenantId) : record);
    },

    async updateProperty(user, accountId, propertyId, changes) {
      await authorize(user, accountId, [WRITE_PROPERTIES]);

      const record = await activeProperty(accountId, propertyId);

      const now = clock.now().toISOString();

      const updated: PropertyRecord = {
        ...record,
        ...changes,
        updatedAt: now,
      };

      requireChanged(
        await repository.updateProperty(
          updated,
          activity(
            user,
            accountId,
            ActivityActionEnum.UPDATED,
            AreaEnum.PROPERTIES,
            ActivityResourceEnum.PROPERTY,
            propertyId,
            now,
          ),
        ),
      );

      return detail(updated);
    },

    async updateTenant(user, accountId, tenantId, changes) {
      await authorize(user, accountId, [WRITE_TENANTS]);

      const record = await tenant(accountId, tenantId);

      requireActive(record);

      const now = clock.now().toISOString();

      const updated: TenantRecord = { ...record, ...changes, updatedAt: now };

      requireChanged(
        await repository.updateTenant(
          updated,
          activity(
            user,
            accountId,
            ActivityActionEnum.UPDATED,
            AreaEnum.TENANTS,
            ActivityResourceEnum.TENANT,
            tenantId,
            now,
          ),
        ),
      );

      return toTenant(updated);
    },
  };
}
