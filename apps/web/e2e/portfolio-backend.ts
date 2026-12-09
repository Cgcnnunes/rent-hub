import type { Page } from '@playwright/test';
import { LABEL_SEPARATOR } from '@rent-hub/contracts';

import {
  data,
  error,
  idSequence,
  listPage,
  noContent,
  notFound,
  readRequest,
} from './mock-route';
import type { Fields, MockRequest } from './mock-route';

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

interface PortfolioContext {
  nextId: (prefix: string) => string;
  portfolio: Portfolio;
}

interface PropertyTarget {
  child: string | undefined;
  childAction: string | undefined;
  childId: string | undefined;
  found: StoredProperty;
}

function tenants(
  { portfolio }: PortfolioContext,
  { body, method, route }: MockRequest,
  itemId: string | undefined,
): Promise<void> {
  if (!itemId) return listPage(route, portfolio.tenants.map(tenant));

  const found = portfolio.tenants.find((entry) => entry.id === itemId);

  if (!found) return notFound(route);

  if (method === 'PATCH') Object.assign(found.fields, body);

  return data(route, tenant(found));
}

function propertyList(
  { portfolio }: PortfolioContext,
  { route, url }: MockRequest,
): Promise<void> {
  const archived = url.searchParams.get('archived') === 'true';

  return listPage(
    route,
    portfolio.properties
      .filter((entry) => (entry.archivedAt !== null) === archived)
      .map(property),
  );
}

function createProperty(
  { nextId, portfolio }: PortfolioContext,
  { body, route }: MockRequest,
): Promise<void> {
  if (!body.name) return error(route, 422, 'VALIDATION_FAILED', ['name']);

  const created: StoredProperty = {
    ...stored(nextId('property')),
    fields: body,
    rooms: [],
    tenantIds: [],
  };

  portfolio.properties.push(created);

  return data(route, property(created), 201);
}

function rooms(
  { nextId }: PortfolioContext,
  { body, method, route }: MockRequest,
  { childAction, childId, found }: PropertyTarget,
): Promise<void> {
  const room = found.rooms.find((entry) => entry.id === childId);
  const isTaken = found.rooms.some(
    (entry) => entry !== room && entry.name === body.name,
  );

  if (method !== 'DELETE' && !childAction && isTaken) {
    return error(route, 409, 'ROOM_NAME_TAKEN');
  }

  if (!childId) {
    const created = { ...stored(nextId('room')), name: String(body.name) };

    found.rooms.push(created);

    return data(route, { ...created, propertyId: found.id }, 201);
  }

  if (!room) return notFound(route);

  if (method === 'DELETE') {
    found.rooms = found.rooms.filter((entry) => entry !== room);

    return noContent(route);
  }

  if (childAction) {
    room.archivedAt = childAction === 'archive' ? ARCHIVED_AT : null;
  } else {
    room.name = String(body.name);
  }

  return data(route, { ...room, propertyId: found.id });
}

function propertyTenants(
  { nextId, portfolio }: PortfolioContext,
  { body, method, route }: MockRequest,
  { childId, found }: PropertyTarget,
): Promise<void> {
  if (method === 'GET') {
    return listPage(
      route,
      portfolio.tenants
        .filter((entry) => found.tenantIds.includes(entry.id))
        .map(tenant),
    );
  }

  if (method === 'DELETE') {
    found.tenantIds = found.tenantIds.filter((id) => id !== childId);

    return noContent(route);
  }

  let linked = portfolio.tenants.find((entry) => entry.id === body.tenantId);

  if (!linked) {
    linked = { ...stored(nextId('tenant')), fields: body };

    portfolio.tenants.push(linked);
  }

  found.tenantIds.push(linked.id);

  return data(route, tenant(linked), 201);
}

function propertyItem(
  context: PortfolioContext,
  request: MockRequest,
  target: PropertyTarget,
): Promise<void> {
  const { portfolio } = context;
  const { body, method, route } = request;
  const { child, found } = target;

  if (child === 'archive' || child === 'unarchive') {
    found.archivedAt = child === 'archive' ? ARCHIVED_AT : null;

    return data(route, property(found));
  }

  if (child === 'rooms') return rooms(context, request, target);

  if (child === 'tenants') return propertyTenants(context, request, target);

  if (method === 'DELETE' && portfolio.deletionBlock) {
    return error(route, 409, portfolio.deletionBlock);
  }

  if (method === 'DELETE') {
    portfolio.properties = portfolio.properties.filter(
      (entry) => entry !== found,
    );

    return noContent(route);
  }

  if (method === 'PATCH') Object.assign(found.fields, body);

  return data(route, property(found));
}

function answerPortfolio(
  context: PortfolioContext,
  request: MockRequest,
): Promise<void> {
  const [, collection, itemId, child, childId, childAction] =
    PORTFOLIO_PATH.exec(request.path) ?? [];

  if (collection === 'tenants') return tenants(context, request, itemId);

  if (!itemId) {
    return request.method === 'GET'
      ? propertyList(context, request)
      : createProperty(context, request);
  }

  const found = context.portfolio.properties.find(
    (entry) => entry.id === itemId,
  );

  if (!found) return notFound(request.route);

  return propertyItem(context, request, {
    child,
    childAction,
    childId,
    found,
  });
}

// Answers the property, room and tenant endpoints. Register it after mockApi so that it takes these paths.
export async function mockPortfolio(
  page: Page,
  portfolio: Portfolio,
): Promise<void> {
  const context = { nextId: idSequence(), portfolio };

  await page.route(
    /\/api\/v1\/accounts\/[^/]+\/(properties|tenants)/,
    (route) => {
      const request = readRequest(route);

      portfolio.requests.push({
        body: request.body,
        method: request.method,
        path: request.path,
      });

      return answerPortfolio(context, request);
    },
  );
}
