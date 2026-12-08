import type { PropertyFields, TenantFields } from '@rent-hub/contracts';

import type { Blocks } from '../../domain/portfolio.ts';
import type { ActivityRecord } from '../activity.ts';
import type { Deletion } from '../lifecycle/lifecycle-service.ts';

export interface RecordTimes {
  accountId: string;
  archivedAt: string | null;
  createdAt: string;
  id: string;
  updatedAt: string;
}

export interface PropertyRecord extends PropertyFields, RecordTimes {
  roomCount: number;
}

export interface RoomRecord extends RecordTimes {
  name: string;
  propertyId: string;
}

export interface TenantRecord extends RecordTimes, TenantFields {}

export interface PropertyTenantLink {
  accountId: string;
  createdAt: string;
  propertyId: string;
  tenantId: string;
}

export type PortfolioTable = 'property' | 'room' | 'tenant';

export interface ArchiveChange {
  accountId: string;
  archivedAt: string | null;
  id: string;
  table: PortfolioTable;
  updatedAt: string;
}

/**
 * Answers what stops a record from being archived or deleted, or a tenant
 * from being removed from a property. Contracts supply the answers; financial
 * history and documents do not exist yet and will add theirs.
 */
export interface PortfolioGuards {
  linkBlocks(
    accountId: string,
    propertyId: string,
    tenantId: string,
  ): Promise<Blocks>;

  propertyBlocks(accountId: string, propertyId: string): Promise<Blocks>;

  roomBlocks(accountId: string, roomId: string): Promise<Blocks>;

  tenantBlocks(accountId: string, tenantId: string): Promise<Blocks>;
}

export interface PortfolioRepository {
  findProperty(accountId: string, id: string): Promise<PropertyRecord | null>;

  findRoom(
    accountId: string,
    propertyId: string,
    id: string,
  ): Promise<RoomRecord | null>;

  findTenant(accountId: string, id: string): Promise<TenantRecord | null>;

  insertProperty(
    record: PropertyRecord,
    activity: ActivityRecord,
  ): Promise<void>;

  insertRoom(record: RoomRecord, activity: ActivityRecord): Promise<boolean>;

  insertTenant(
    record: TenantRecord,
    activities: ActivityRecord[],
    link: PropertyTenantLink | null,
  ): Promise<boolean>;

  isLinked(link: PropertyTenantLink): Promise<boolean>;

  link(link: PropertyTenantLink, activity: ActivityRecord): Promise<boolean>;

  listProperties(
    accountId: string,
    archived: boolean,
  ): Promise<PropertyRecord[]>;

  listPropertyTenants(
    accountId: string,
    propertyId: string,
  ): Promise<TenantRecord[]>;

  listRooms(accountId: string, propertyId: string): Promise<RoomRecord[]>;

  listTenants(accountId: string, archived: boolean): Promise<TenantRecord[]>;

  setArchived(
    change: ArchiveChange,
    activity: ActivityRecord,
  ): Promise<boolean>;

  softDelete(table: PortfolioTable, deletion: Deletion): Promise<boolean>;

  unlink(link: PropertyTenantLink, activity: ActivityRecord): Promise<boolean>;

  updateProperty(
    record: PropertyRecord,
    activity: ActivityRecord,
  ): Promise<boolean>;

  updateRoom(record: RoomRecord, activity: ActivityRecord): Promise<boolean>;

  updateTenant(
    record: TenantRecord,
    activity: ActivityRecord,
  ): Promise<boolean>;
}
