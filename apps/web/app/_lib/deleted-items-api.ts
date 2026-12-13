import { AREAS, HttpMethodEnum } from '@rent-hub/contracts';
import type { DeletedItem, ResourceReference } from '@rent-hub/contracts';

import { apiRequest, isObject, listOf, parseNothing } from './api';
import type { ApiResult } from './api';
import { oneOf } from './contracts-api';

function referenceOf(value: unknown): ResourceReference | null {
  if (!isObject(value)) return null;

  const { resourceId, resourceType } = value;

  return typeof resourceId === 'string' && typeof resourceType === 'string'
    ? { resourceId, resourceType }
    : null;
}

function deletedItemOf(value: unknown): DeletedItem | null {
  const reference = referenceOf(value);

  if (!reference || !isObject(value)) return null;

  const area = oneOf(AREAS, value.area);

  const associatedArea = value.associatedArea === null ? null : oneOf(AREAS, value.associatedArea);

  const parent = referenceOf(value.parent);

  const { deletedAt, deletedByUserId, label, purgeAfter } = value;

  return area &&
    associatedArea !== undefined &&
    (parent !== null || value.parent === null) &&
    typeof deletedAt === 'string' &&
    typeof deletedByUserId === 'string' &&
    typeof label === 'string' &&
    typeof purgeAfter === 'string'
    ? {
        ...reference,
        area,
        associatedArea,
        deletedAt,
        deletedByUserId,
        label,
        parent,
        purgeAfter,
      }
    : null;
}

function deletedItemsPath(accountId: string): string {
  return `/accounts/${accountId}/deleted-items`;
}

// Lists the deleted records that can still be recovered and that the member may see.
export function listDeletedItems(accountId: string): Promise<ApiResult<DeletedItem[]>> {
  return apiRequest(HttpMethodEnum.GET, deletedItemsPath(accountId), listOf(deletedItemOf));
}

export function restoreDeletedItem(
  accountId: string,
  { resourceId, resourceType }: ResourceReference,
): Promise<ApiResult<true>> {
  return apiRequest(
    HttpMethodEnum.POST,
    `${deletedItemsPath(accountId)}/${resourceType}/${resourceId}/restore`,
    parseNothing,
  );
}
