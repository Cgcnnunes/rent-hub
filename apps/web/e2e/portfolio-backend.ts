import type { Page } from '@playwright/test';
import { LABEL_SEPARATOR } from '@rent-hub/contracts';

import { error } from './backend';

const CREATED_AT = '2026-12-01T12:00:00.000Z';
const ARCHIVED_AT = '2026-12-05T12:00:00.000Z';
const PORTFOLIO_PATH =
  /^\/accounts\/[^/]+\/(properties|tenants)(?:\/([^/]+))?(?:\/([^/]+))?(?:\/([^/]+))?(?:\/([^/]+))?$/;

export const PROPERTY_ID = 'property-1';
export const PROPERTY_NAME = 'Apartamento da Baixa';
export const ROOM_NAME = 'Quarto azul';
export const SPACE_NAME = `${PROPERTY_NAME}${LABEL_SEPARATOR}${ROOM_NAME}`;
export const ARCHIVED_PROPERTY_ID = 'property-2';
export const TENANT_ID = 'tenant-1';
export const OTHER_TENANT_ID = 'tenant-2';

type Fields = Record<string, unknown>;

interface Stored {
  archivedAt: string | null;
  createdAt: string;
  id: string;
  updatedAt: string;
}

interface StoredProperty extends Stored {
  fields: Fields;
  rooms: (Stored & { name: string })[];
  tenantIds: string[];
}

interface StoredTenant extends Stored {
  fields: Fields;
}

export interface Portfolio {
  // Forces the next deletion of a property to be refused with this code.
  deletionBlock: string | null;
  properties: StoredProperty[];
  requests: { body: unknown; method: string; path: string }[];
  tenants: StoredTenant[];
}

function stored(id: string, archivedAt: string | null = null): Stored {
  return { archivedAt, createdAt: CREATED_AT, id, updatedAt: CREATED_AT };
}

export function createPortfolio(): Portfolio {
  return {
    deletionBlock: null,
    properties: [
      {
        ...stored(PROPERTY_ID),
        fields: {
          address: 'Rua das Flores',
          areaSquareMeters: 82.5,
          bedrooms: 2,
          buildingNumber: '12',
          floorDoor: '3.º Esq.',
          locality: 'Lisboa',
          name: PROPERTY_NAME,
          notes: null,
          postalCode: '1100-200',
          type: 'apartment',
        },
        rooms: [{ ...stored('room-1'), name: ROOM_NAME }],
        tenantIds: [TENANT_ID],
      },
      {
        ...stored(ARCHIVED_PROPERTY_ID, ARCHIVED_AT),
        fields: {
          address: 'Travessa do Sol',
          areaSquareMeters: null,
          bedrooms: null,
          buildingNumber: null,
          floorDoor: null,
          locality: 'Porto',
          name: 'Garagem antiga',
          notes: null,
          postalCode: '4000-100',
          type: 'garage',
        },
        rooms: [],
        tenantIds: [],
      },
    ],
    requests: [],
    tenants: [
      {
        ...stored(TENANT_ID),
        fields: {
          email: 'maria@example.test',
          name: 'Maria Santos',
          nif: null,
          phone: '912345678',
        },
      },
      {
        ...stored(OTHER_TENANT_ID),
        fields: { email: null, name: 'Bruno Costa', nif: null, phone: null },
      },
    ],
  };
}

function property(entry: StoredProperty) {
  const { archivedAt, createdAt, fields, id, rooms, updatedAt } = entry;

  return {
    archivedAt,
    createdAt,
    id,
    updatedAt,
    ...fields,
    roomCount: rooms.filter((room) => room.archivedAt === null).length,
    rooms: rooms.map((room) => ({ ...room, propertyId: entry.id })),
  };
}

function tenant(entry: StoredTenant) {
  const { fields, ...rest } = entry;

  return { ...rest, ...fields };
}

function list(data: unknown[]) {
  return { json: { data, page: { nextCursor: null } } };
}

// Answers the property, room and tenant endpoints. Register it after mockApi so that it takes these paths.
export async function mockPortfolio(
  page: Page,
  portfolio: Portfolio,
): Promise<void> {
  let sequence = 0;

  const nextId = (prefix: string): string => {
    sequence += 1;

    return `${prefix}-new-${sequence}`;
  };

  await page.route(
    /\/api\/v1\/accounts\/[^/]+\/(properties|tenants)/,
    async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const path = url.pathname.replace('/api/v1', '');
      const method = request.method();
      const body = (request.postDataJSON() ?? {}) as Fields;
      const [, collection, itemId, child, childId, childAction] =
        PORTFOLIO_PATH.exec(path) ?? [];

      portfolio.requests.push({ body, method, path });

      if (collection === 'tenants') {
        const found = portfolio.tenants.find((entry) => entry.id === itemId);

        if (!itemId) {
          return route.fulfill(list(portfolio.tenants.map(tenant)));
        }

        if (!found) return error(route, 404, 'NOT_FOUND');

        if (method === 'PATCH') Object.assign(found.fields, body);

        return route.fulfill({ json: { data: tenant(found) } });
      }

      if (!itemId && method === 'GET') {
        const archived = url.searchParams.get('archived') === 'true';

        return route.fulfill(
          list(
            portfolio.properties
              .filter((entry) => (entry.archivedAt !== null) === archived)
              .map(property),
          ),
        );
      }

      if (!itemId) {
        if (!body.name) return error(route, 422, 'VALIDATION_FAILED', ['name']);

        const created: StoredProperty = {
          ...stored(nextId('property')),
          fields: body,
          rooms: [],
          tenantIds: [],
        };

        portfolio.properties.push(created);

        return route.fulfill({
          json: { data: property(created) },
          status: 201,
        });
      }

      const found = portfolio.properties.find((entry) => entry.id === itemId);

      if (!found) return error(route, 404, 'NOT_FOUND');

      if (child === 'archive' || child === 'unarchive') {
        found.archivedAt = child === 'archive' ? ARCHIVED_AT : null;

        return route.fulfill({ json: { data: property(found) } });
      }

      if (child === 'rooms') {
        const room = found.rooms.find((entry) => entry.id === childId);
        const isTaken = found.rooms.some(
          (entry) => entry !== room && entry.name === body.name,
        );

        if (method !== 'DELETE' && !childAction && isTaken) {
          return error(route, 409, 'ROOM_NAME_TAKEN');
        }

        if (!childId) {
          const created = {
            ...stored(nextId('room')),
            name: String(body.name),
          };

          found.rooms.push(created);

          return route.fulfill({
            json: { data: { ...created, propertyId: found.id } },
            status: 201,
          });
        }

        if (!room) return error(route, 404, 'NOT_FOUND');

        if (method === 'DELETE') {
          found.rooms = found.rooms.filter((entry) => entry !== room);

          return route.fulfill({ status: 204 });
        }

        if (childAction) {
          room.archivedAt = childAction === 'archive' ? ARCHIVED_AT : null;
        } else {
          room.name = String(body.name);
        }

        return route.fulfill({
          json: { data: { ...room, propertyId: found.id } },
        });
      }

      if (child === 'tenants') {
        if (method === 'GET') {
          return route.fulfill(
            list(
              portfolio.tenants
                .filter((entry) => found.tenantIds.includes(entry.id))
                .map(tenant),
            ),
          );
        }

        if (method === 'DELETE') {
          found.tenantIds = found.tenantIds.filter((id) => id !== childId);

          return route.fulfill({ status: 204 });
        }

        let linked = portfolio.tenants.find(
          (entry) => entry.id === body.tenantId,
        );

        if (!linked) {
          linked = { ...stored(nextId('tenant')), fields: body };

          portfolio.tenants.push(linked);
        }

        found.tenantIds.push(linked.id);

        return route.fulfill({ json: { data: tenant(linked) }, status: 201 });
      }

      if (method === 'DELETE') {
        if (portfolio.deletionBlock) {
          return error(route, 409, portfolio.deletionBlock);
        }

        portfolio.properties = portfolio.properties.filter(
          (entry) => entry !== found,
        );

        return route.fulfill({ status: 204 });
      }

      if (method === 'PATCH') Object.assign(found.fields, body);

      return route.fulfill({ json: { data: property(found) } });
    },
  );
}
