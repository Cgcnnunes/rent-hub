import type { Page } from '@playwright/test';

import { USER_ID } from './backend';
import { error, listPage, noContent, notFound, queuedFailure, readRequest } from './mock-route';
import type { Failure } from './mock-route';

const DELETED_ITEMS_ROUTE = /\/api\/v1\/accounts\/[^/]+\/deleted-items/;
const RESTORE_PATH = /^\/accounts\/[^/]+\/deleted-items\/([^/]+)\/([^/]+)\/restore$/;

interface Reference {
  resourceId: string;
  resourceType: string;
}

interface StoredItem extends Reference {
  area: string;
  associatedArea: string | null;
  deletedAt: string;
  deletedByUserId: string;
  label: string;
  parent: Reference | null;
  purgeAfter: string;
}

export interface DeletedItems {
  // Answers the next recovery with this error instead of applying it.
  failNext: Failure | null;
  items: StoredItem[];
  // The paths of the recoveries the page asked for.
  restored: string[];
}

const DELETED_PROPERTY: Reference = { resourceId: 'property-9', resourceType: 'property' };

/** A deleted record; the days are the ones the API would store, 30 days apart. */
export function deletedItem(
  resourceType: string,
  area: string,
  label: string,
  [deletedOn, purgedOn]: [string, string],
  rest: Partial<StoredItem> = {},
): StoredItem {
  return {
    area,
    associatedArea: null,
    deletedAt: `${deletedOn}T12:00:00.000Z`,
    deletedByUserId: USER_ID,
    label,
    parent: null,
    purgeAfter: `${purgedOn}T12:00:00.000Z`,
    resourceId: `${resourceType}-9`,
    resourceType,
    ...rest,
  };
}

/** Most recently deleted first, as the API lists them; the mocked day is 2026-12-08. */
export function createDeletedItems(): DeletedItems {
  return {
    failNext: null,
    items: [
      deletedItem('expected_rent', 'payments', '2026-11-01 · 2026-11-30', [
        '2026-12-06',
        '2027-01-05',
      ]),
      deletedItem('property', 'properties', 'Casa da Serra', ['2026-12-05', '2027-01-04']),
      deletedItem('room', 'properties', 'Quarto azul', ['2026-12-04', '2027-01-03'], {
        parent: DELETED_PROPERTY,
      }),
      deletedItem('expense', 'expenses', 'Reparação da caldeira', ['2026-11-10', '2026-12-10']),
    ],
    restored: [],
  };
}

// Answers the deleted-items endpoints.
export async function mockDeletedItems(page: Page, deleted: DeletedItems): Promise<void> {
  await page.route(DELETED_ITEMS_ROUTE, (route) => {
    const request = readRequest(route);

    const failed = queuedFailure(deleted, request);

    if (failed) return failed;

    const [, resourceType, resourceId] = RESTORE_PATH.exec(request.path) ?? [];

    if (resourceId === undefined) return listPage(route, deleted.items);

    const isItem = (entry: Reference) =>
      entry.resourceId === resourceId && entry.resourceType === resourceType;

    const found = deleted.items.find(isItem);

    if (!found) return notFound(route);

    if (deleted.items.some((entry) => entry.resourceId === found.parent?.resourceId)) {
      return error(route, 409, 'PARENT_DELETED');
    }

    deleted.items = deleted.items.filter((entry) => entry !== found);
    deleted.restored.push(request.path);

    return noContent(route);
  });
}
