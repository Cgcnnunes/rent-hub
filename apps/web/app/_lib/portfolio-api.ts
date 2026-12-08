import { PROPERTY_TYPES } from '@rent-hub/contracts';
import type {
  Property,
  PropertyDetail,
  PropertyFields,
  PropertyType,
  Room,
  Tenant,
  TenantFields,
} from '@rent-hub/contracts';

import { apiRequest, dataOf, isObject, parseNothing } from './api';
import type { ApiResult } from './api';

const GET_METHOD = 'GET';

const POST_METHOD = 'POST';

const PATCH_METHOD = 'PATCH';

const DELETE_METHOD = 'DELETE';

const ARCHIVED_QUERY = '?archived=true';

export const ARCHIVED_CODE = 'ARCHIVED';

export const ACTIVE_COMMITMENTS_CODE = 'ACTIVE_COMMITMENTS';

export const RETAINED_HISTORY_CODE = 'RETAINED_HISTORY';

export const DOCUMENTS_ATTACHED_CODE = 'DOCUMENTS_ATTACHED';

export const ROOM_NAME_TAKEN_CODE = 'ROOM_NAME_TAKEN';

export const FORBIDDEN_CODE = 'FORBIDDEN';

export const NOT_FOUND_CODE = 'NOT_FOUND';

export const VALIDATION_FAILED_CODE = 'VALIDATION_FAILED';

type Json = Record<string, unknown>;

function isOptionalText(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isOptionalNumber(value: unknown): value is number | null {
  return value === null || typeof value === 'number';
}

function typeOf(value: unknown): PropertyType | null | undefined {
  if (value === null) return null;

  return PROPERTY_TYPES.find((candidate) => candidate === value);
}

function propertyOf(value: unknown): Property | null {
  if (!isObject(value)) return null;

  const {
    address,
    archivedAt,
    areaSquareMeters,
    bedrooms,
    buildingNumber,
    createdAt,
    floorDoor,
    id,
    locality,
    name,
    notes,
    postalCode,
    roomCount,
    updatedAt,
  } = value;

  const type = typeOf(value.type);

  if (
    typeof address !== 'string' ||
    !isOptionalText(archivedAt) ||
    !isOptionalNumber(areaSquareMeters) ||
    !isOptionalNumber(bedrooms) ||
    !isOptionalText(buildingNumber) ||
    typeof createdAt !== 'string' ||
    !isOptionalText(floorDoor) ||
    typeof id !== 'string' ||
    typeof locality !== 'string' ||
    typeof name !== 'string' ||
    !isOptionalText(notes) ||
    typeof postalCode !== 'string' ||
    typeof roomCount !== 'number' ||
    type === undefined ||
    typeof updatedAt !== 'string'
  ) {
    return null;
  }

  return {
    address,
    archivedAt,
    areaSquareMeters,
    bedrooms,
    buildingNumber,
    createdAt,
    floorDoor,
    id,
    locality,
    name,
    notes,
    postalCode,
    roomCount,
    type,
    updatedAt,
  };
}

function roomOf(value: unknown): Room | null {
  if (!isObject(value)) return null;

  const { archivedAt, createdAt, id, name, propertyId, updatedAt } = value;

  if (
    !isOptionalText(archivedAt) ||
    typeof createdAt !== 'string' ||
    typeof id !== 'string' ||
    typeof name !== 'string' ||
    typeof propertyId !== 'string' ||
    typeof updatedAt !== 'string'
  ) {
    return null;
  }

  return { archivedAt, createdAt, id, name, propertyId, updatedAt };
}

function tenantOf(value: unknown): Tenant | null {
  if (!isObject(value)) return null;

  const { archivedAt, createdAt, email, id, name, nif, phone, updatedAt } =
    value;

  if (
    !isOptionalText(archivedAt) ||
    typeof createdAt !== 'string' ||
    !isOptionalText(email) ||
    typeof id !== 'string' ||
    typeof name !== 'string' ||
    !isOptionalText(nif) ||
    !isOptionalText(phone) ||
    typeof updatedAt !== 'string'
  ) {
    return null;
  }

  return { archivedAt, createdAt, email, id, name, nif, phone, updatedAt };
}

function listOf<Item>(
  parse: (value: unknown) => Item | null,
): (value: unknown) => Item[] | null {
  return (value) => {
    const data = dataOf(value);

    if (!Array.isArray(data)) return null;

    const items: Item[] = [];

    for (const entry of data) {
      const item = parse(entry);

      if (!item) return null;

      items.push(item);
    }

    return items;
  };
}

function parseDetail(value: unknown): PropertyDetail | null {
  const data = dataOf(value);

  const property = propertyOf(data);

  const rooms = listOf(roomOf)({ data: isObject(data) ? data.rooms : null });

  return property && rooms ? { ...property, rooms } : null;
}

function parseRoom(value: unknown): Room | null {
  return roomOf(dataOf(value));
}

function parseTenant(value: unknown): Tenant | null {
  return tenantOf(dataOf(value));
}

function propertiesPath(accountId: string): string {
  return `/accounts/${accountId}/properties`;
}

function propertyPath(accountId: string, propertyId: string): string {
  return `${propertiesPath(accountId)}/${propertyId}`;
}

function tenantPath(accountId: string, tenantId: string): string {
  return `/accounts/${accountId}/tenants/${tenantId}`;
}

export function listProperties(
  accountId: string,
  archived: boolean,
): Promise<ApiResult<Property[]>> {
  return apiRequest(
    GET_METHOD,
    `${propertiesPath(accountId)}${archived ? ARCHIVED_QUERY : ''}`,
    listOf(propertyOf),
  );
}

export function getProperty(
  accountId: string,
  propertyId: string,
): Promise<ApiResult<PropertyDetail>> {
  return apiRequest(
    GET_METHOD,
    propertyPath(accountId, propertyId),
    parseDetail,
  );
}

export function createProperty(
  accountId: string,
  fields: PropertyFields,
): Promise<ApiResult<PropertyDetail>> {
  return apiRequest(
    POST_METHOD,
    propertiesPath(accountId),
    parseDetail,
    fields,
  );
}

export function updateProperty(
  accountId: string,
  propertyId: string,
  fields: PropertyFields,
): Promise<ApiResult<PropertyDetail>> {
  return apiRequest(
    PATCH_METHOD,
    propertyPath(accountId, propertyId),
    parseDetail,
    fields,
  );
}

export function setPropertyArchived(
  accountId: string,
  propertyId: string,
  archived: boolean,
): Promise<ApiResult<PropertyDetail>> {
  return apiRequest(
    POST_METHOD,
    `${propertyPath(accountId, propertyId)}/${archived ? 'archive' : 'unarchive'}`,
    parseDetail,
    {},
  );
}

export function deleteProperty(
  accountId: string,
  propertyId: string,
): Promise<ApiResult<true>> {
  return apiRequest(
    DELETE_METHOD,
    propertyPath(accountId, propertyId),
    parseNothing,
    {},
  );
}

export function createRoom(
  accountId: string,
  propertyId: string,
  name: string,
): Promise<ApiResult<Room>> {
  return apiRequest(
    POST_METHOD,
    `${propertyPath(accountId, propertyId)}/rooms`,
    parseRoom,
    { name },
  );
}

export function renameRoom(
  accountId: string,
  propertyId: string,
  roomId: string,
  name: string,
): Promise<ApiResult<Room>> {
  return apiRequest(
    PATCH_METHOD,
    `${propertyPath(accountId, propertyId)}/rooms/${roomId}`,
    parseRoom,
    { name },
  );
}

export function setRoomArchived(
  accountId: string,
  propertyId: string,
  roomId: string,
  archived: boolean,
): Promise<ApiResult<Room>> {
  return apiRequest(
    POST_METHOD,
    `${propertyPath(accountId, propertyId)}/rooms/${roomId}/${archived ? 'archive' : 'unarchive'}`,
    parseRoom,
    {},
  );
}

export function deleteRoom(
  accountId: string,
  propertyId: string,
  roomId: string,
): Promise<ApiResult<true>> {
  return apiRequest(
    DELETE_METHOD,
    `${propertyPath(accountId, propertyId)}/rooms/${roomId}`,
    parseNothing,
    {},
  );
}

export function listPropertyTenants(
  accountId: string,
  propertyId: string,
): Promise<ApiResult<Tenant[]>> {
  return apiRequest(
    GET_METHOD,
    `${propertyPath(accountId, propertyId)}/tenants`,
    listOf(tenantOf),
  );
}

export function listTenants(accountId: string): Promise<ApiResult<Tenant[]>> {
  return apiRequest(
    GET_METHOD,
    `/accounts/${accountId}/tenants`,
    listOf(tenantOf),
  );
}

export function addPropertyTenant(
  accountId: string,
  propertyId: string,
  tenant: Json,
): Promise<ApiResult<Tenant>> {
  return apiRequest(
    POST_METHOD,
    `${propertyPath(accountId, propertyId)}/tenants`,
    parseTenant,
    tenant,
  );
}

export function removePropertyTenant(
  accountId: string,
  propertyId: string,
  tenantId: string,
): Promise<ApiResult<true>> {
  return apiRequest(
    DELETE_METHOD,
    `${propertyPath(accountId, propertyId)}/tenants/${tenantId}`,
    parseNothing,
    {},
  );
}

export function getTenant(
  accountId: string,
  tenantId: string,
): Promise<ApiResult<Tenant>> {
  return apiRequest(GET_METHOD, tenantPath(accountId, tenantId), parseTenant);
}

export function updateTenant(
  accountId: string,
  tenantId: string,
  fields: TenantFields,
): Promise<ApiResult<Tenant>> {
  return apiRequest(
    PATCH_METHOD,
    tenantPath(accountId, tenantId),
    parseTenant,
    fields,
  );
}
