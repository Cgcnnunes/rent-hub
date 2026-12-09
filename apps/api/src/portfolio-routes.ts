import {
  API_BASE_PATH,
  AREA_MAXIMUM_SQUARE_METERS,
  BEDROOMS_MAXIMUM,
  BUILDING_NUMBER_MAXIMUM_LENGTH,
  ErrorCodeEnum,
  FLOOR_DOOR_MAXIMUM_LENGTH,
  FieldErrorCodeEnum,
  HttpMethodEnum,
  HttpStatusEnum,
  LOCALITY_MAXIMUM_LENGTH,
  PROPERTY_ADDRESS_MAXIMUM_LENGTH,
  PROPERTY_NAME_MAXIMUM_LENGTH,
  PROPERTY_NOTES_MAXIMUM_LENGTH,
  QueryParameterEnum,
  ROOM_NAME_MAXIMUM_LENGTH,
  RequestFieldEnum,
  TENANT_NAME_MAXIMUM_LENGTH,
} from '@rent-hub/contracts';
import type {
  PropertyFields,
  PropertyListResponse,
  PropertyResponse,
  RoomResponse,
  TenantFields,
  TenantListResponse,
  TenantResponse,
} from '@rent-hub/contracts';

import { accountApiError } from './account-routes.ts';
import { PortfolioError } from './application/portfolio/portfolio-service.ts';
import type {
  NewPropertyTenant,
  PortfolioService,
} from './application/portfolio/portfolio-service.ts';
import type { RequireUser } from './auth-routes.ts';
import {
  TENANT_EMAIL_MAXIMUM_LENGTH,
  isNif,
  isPhone,
  isPostalCode,
  isPropertyType,
  isTenantEmail,
} from './domain/portfolio.ts';
import {
  apiNotFound,
  conflict,
  forbidden,
  malformedRequest,
  validationFailed,
} from './errors.ts';
import type { ApiError } from './errors.ts';
import type { Route } from './handler.ts';
import {
  IDENTIFIER_PATTERN,
  createReader,
  defined,
  finish,
  optionalNumber,
  optionalText,
  requiredText,
} from './field-reader.ts';
import type { Input, Reader } from './field-reader.ts';
import { readJsonObject } from './request-body.ts';
import { createUserRoutes, json, noContent } from './user-routes.ts';
import type { RouteDefinition } from './user-routes.ts';

const ACCOUNT_PATH = `${API_BASE_PATH}/accounts/:accountId`;

const PROPERTIES_PATH = `${ACCOUNT_PATH}/properties`;

const PROPERTY_PATH = `${PROPERTIES_PATH}/:propertyId`;

const ROOMS_PATH = `${PROPERTY_PATH}/rooms`;

const ROOM_PATH = `${ROOMS_PATH}/:roomId`;

const PROPERTY_TENANTS_PATH = `${PROPERTY_PATH}/tenants`;

const PROPERTY_TENANT_PATH = `${PROPERTY_TENANTS_PATH}/:tenantId`;

const TENANTS_PATH = `${ACCOUNT_PATH}/tenants`;

const TENANT_PATH = `${TENANTS_PATH}/:tenantId`;

const ARCHIVE_SEGMENT = '/archive';

const UNARCHIVE_SEGMENT = '/unarchive';

const TRUE_TEXT = 'true';

const FALSE_TEXT = 'false';

const PHONE_MAXIMUM_LENGTH = 20;

const NIF_LENGTH = 9;

const POSTAL_CODE_LENGTH = 8;

const LAST_PAGE = { nextCursor: null };

function toApiError(error: unknown): ApiError | null {
  if (!(error instanceof PortfolioError)) return accountApiError(error);

  switch (error.reason) {
    case 'archived':
      return conflict(
        ErrorCodeEnum.ARCHIVED,
        'Restore this record from the archive before changing it.',
      );
    case 'commitments':
      return conflict(
        ErrorCodeEnum.ACTIVE_COMMITMENTS,
        'This record has an active or future contract or an unresolved renewal.',
      );
    case 'documents':
      return conflict(
        ErrorCodeEnum.DOCUMENTS_ATTACHED,
        'Move or delete the attached documents first.',
      );
    case 'duplicate_room':
      return conflict(
        ErrorCodeEnum.ROOM_NAME_TAKEN,
        'This property already has a room with this name.',
      );
    case 'forbidden':
      return forbidden();
    case 'history':
      return conflict(
        ErrorCodeEnum.RETAINED_HISTORY,
        'This record has contract or financial history. Archive it instead.',
      );
    case 'not_found':
      return apiNotFound();
  }
}

const PROPERTY_FIELDS = [
  'address',
  'areaSquareMeters',
  'bedrooms',
  'buildingNumber',
  'floorDoor',
  'locality',
  'name',
  'notes',
  'postalCode',
  'type',
] as const;

const TENANT_FIELDS = ['email', 'name', 'nif', 'phone'] as const;

function isBedrooms(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= BEDROOMS_MAXIMUM;
}

function isArea(value: number): boolean {
  return (
    Number.isFinite(value) && value > 0 && value <= AREA_MAXIMUM_SQUARE_METERS
  );
}

function readType(reader: Reader): PropertyFields['type'] | undefined {
  const value = reader.input.type;

  if (value === undefined) return reader.partial ? undefined : null;

  if (value === null) return null;

  if (!isPropertyType(value)) {
    reader.problems.push({ code: FieldErrorCodeEnum.INVALID, field: 'type' });

    return undefined;
  }

  return value;
}

function parseProperty(
  input: Input,
  partial: boolean,
): Partial<PropertyFields> {
  const reader = createReader(input, PROPERTY_FIELDS, partial);

  const changes = defined({
    address: requiredText(reader, 'address', PROPERTY_ADDRESS_MAXIMUM_LENGTH),
    areaSquareMeters: optionalNumber(reader, 'areaSquareMeters', isArea),
    bedrooms: optionalNumber(reader, 'bedrooms', isBedrooms),
    buildingNumber: optionalText(
      reader,
      'buildingNumber',
      BUILDING_NUMBER_MAXIMUM_LENGTH,
    ),
    floorDoor: optionalText(reader, 'floorDoor', FLOOR_DOOR_MAXIMUM_LENGTH),
    locality: requiredText(reader, 'locality', LOCALITY_MAXIMUM_LENGTH),
    name: requiredText(
      reader,
      RequestFieldEnum.NAME,
      PROPERTY_NAME_MAXIMUM_LENGTH,
    ),
    notes: optionalText(reader, 'notes', PROPERTY_NOTES_MAXIMUM_LENGTH),
    postalCode: requiredText(
      reader,
      'postalCode',
      POSTAL_CODE_LENGTH,
      isPostalCode,
    ),
    type: readType(reader),
  });

  finish(reader);

  return changes;
}

function isPropertyFields(
  value: Partial<PropertyFields>,
): value is PropertyFields {
  return PROPERTY_FIELDS.every((field) => value[field] !== undefined);
}

function newProperty(input: Input): PropertyFields {
  const fields = parseProperty(input, false);

  if (!isPropertyFields(fields)) throw malformedRequest();

  return fields;
}

function parseTenant(input: Input, partial: boolean): Partial<TenantFields> {
  const reader = createReader(input, TENANT_FIELDS, partial);

  const changes = defined({
    email: optionalText(
      reader,
      'email',
      TENANT_EMAIL_MAXIMUM_LENGTH,
      isTenantEmail,
    ),
    name: requiredText(
      reader,
      RequestFieldEnum.NAME,
      TENANT_NAME_MAXIMUM_LENGTH,
    ),
    nif: optionalText(reader, 'nif', NIF_LENGTH, isNif),
    phone: optionalText(reader, 'phone', PHONE_MAXIMUM_LENGTH, isPhone),
  });

  finish(reader);

  return changes;
}

function isTenantFields(value: Partial<TenantFields>): value is TenantFields {
  return TENANT_FIELDS.every((field) => value[field] !== undefined);
}

function newTenant(input: Input): TenantFields {
  const fields = parseTenant(input, false);

  if (!isTenantFields(fields)) throw malformedRequest();

  return fields;
}

function parsePropertyTenant(input: Input): NewPropertyTenant {
  if (!Object.hasOwn(input, RequestFieldEnum.TENANT_ID)) {
    return { fields: newTenant(input) };
  }

  const reader = createReader(input, [RequestFieldEnum.TENANT_ID], false);

  const tenantId = input[RequestFieldEnum.TENANT_ID];

  if (typeof tenantId !== 'string' || !IDENTIFIER_PATTERN.test(tenantId)) {
    reader.problems.push({
      code: FieldErrorCodeEnum.INVALID,
      field: RequestFieldEnum.TENANT_ID,
    });

    throw validationFailed(reader.problems);
  }

  finish(reader);

  return { tenantId };
}

function parseRoomName(input: Input): string {
  const reader = createReader(input, [RequestFieldEnum.NAME], false);

  const name = requiredText(
    reader,
    RequestFieldEnum.NAME,
    ROOM_NAME_MAXIMUM_LENGTH,
  );

  finish(reader);

  if (name === undefined) throw malformedRequest();

  return name;
}

function readArchived(url: URL): boolean {
  for (const name of url.searchParams.keys()) {
    if (
      name !== QueryParameterEnum.ARCHIVED ||
      url.searchParams.getAll(name).length > 1
    ) {
      throw malformedRequest();
    }
  }

  const value = url.searchParams.get(QueryParameterEnum.ARCHIVED);

  if (value !== null && value !== TRUE_TEXT && value !== FALSE_TEXT) {
    throw malformedRequest();
  }

  return value === TRUE_TEXT;
}

function archiveRoutes(
  path: string,
  setArchived: (
    input: Parameters<RouteDefinition['handle']>[0],
    archived: boolean,
  ) => Promise<unknown>,
): RouteDefinition[] {
  return [
    { archived: true, segment: ARCHIVE_SEGMENT },
    { archived: false, segment: UNARCHIVE_SEGMENT },
  ].map(({ archived, segment }) => ({
    async handle(input) {
      return json({ data: await setArchived(input, archived) });
    },
    method: HttpMethodEnum.POST,
    pattern: `${path}${segment}`,
  }));
}

export function createPortfolioRoutes(
  portfolio: PortfolioService,
  requireUser: RequireUser,
  appOrigin: string,
): Route {
  const propertyRoutes: RouteDefinition[] = [
    {
      async handle({ parameters, url, user }) {
        const body: PropertyListResponse = {
          data: await portfolio.listProperties(
            user,
            parameters.accountId,
            readArchived(url),
          ),
          page: LAST_PAGE,
        };

        return json(body);
      },
      method: HttpMethodEnum.GET,
      pattern: PROPERTIES_PATH,
    },
    {
      async handle({ parameters, request, user }) {
        const body: PropertyResponse = {
          data: await portfolio.createProperty(
            user,
            parameters.accountId,
            newProperty(await readJsonObject(request)),
          ),
        };

        return json(body, HttpStatusEnum.CREATED);
      },
      method: HttpMethodEnum.POST,
      pattern: PROPERTIES_PATH,
    },
    {
      async handle({ parameters, user }) {
        const body: PropertyResponse = {
          data: await portfolio.getProperty(
            user,
            parameters.accountId,
            parameters.propertyId,
          ),
        };

        return json(body);
      },
      method: HttpMethodEnum.GET,
      pattern: PROPERTY_PATH,
    },
    {
      async handle({ parameters, request, user }) {
        const body: PropertyResponse = {
          data: await portfolio.updateProperty(
            user,
            parameters.accountId,
            parameters.propertyId,
            parseProperty(await readJsonObject(request), true),
          ),
        };

        return json(body);
      },
      method: HttpMethodEnum.PATCH,
      pattern: PROPERTY_PATH,
    },
    {
      async handle({ parameters, user }) {
        await portfolio.deleteProperty(
          user,
          parameters.accountId,
          parameters.propertyId,
        );

        return noContent();
      },
      method: HttpMethodEnum.DELETE,
      pattern: PROPERTY_PATH,
    },
    ...archiveRoutes(PROPERTY_PATH, ({ parameters, user }, archived) =>
      portfolio.setPropertyArchived(
        user,
        parameters.accountId,
        parameters.propertyId,
        archived,
      ),
    ),
  ];

  const roomRoutes: RouteDefinition[] = [
    {
      async handle({ parameters, request, user }) {
        const body: RoomResponse = {
          data: await portfolio.createRoom(
            user,
            parameters.accountId,
            parameters.propertyId,
            parseRoomName(await readJsonObject(request)),
          ),
        };

        return json(body, HttpStatusEnum.CREATED);
      },
      method: HttpMethodEnum.POST,
      pattern: ROOMS_PATH,
    },
    {
      async handle({ parameters, request, user }) {
        const body: RoomResponse = {
          data: await portfolio.renameRoom(
            user,
            parameters.accountId,
            parameters.propertyId,
            parameters.roomId,
            parseRoomName(await readJsonObject(request)),
          ),
        };

        return json(body);
      },
      method: HttpMethodEnum.PATCH,
      pattern: ROOM_PATH,
    },
    {
      async handle({ parameters, user }) {
        await portfolio.deleteRoom(
          user,
          parameters.accountId,
          parameters.propertyId,
          parameters.roomId,
        );

        return noContent();
      },
      method: HttpMethodEnum.DELETE,
      pattern: ROOM_PATH,
    },
    ...archiveRoutes(ROOM_PATH, ({ parameters, user }, archived) =>
      portfolio.setRoomArchived(
        user,
        parameters.accountId,
        parameters.propertyId,
        parameters.roomId,
        archived,
      ),
    ),
  ];

  const propertyTenantRoutes: RouteDefinition[] = [
    {
      async handle({ parameters, user }) {
        const body: TenantListResponse = {
          data: await portfolio.listPropertyTenants(
            user,
            parameters.accountId,
            parameters.propertyId,
          ),
          page: LAST_PAGE,
        };

        return json(body);
      },
      method: HttpMethodEnum.GET,
      pattern: PROPERTY_TENANTS_PATH,
    },
    {
      async handle({ parameters, request, user }) {
        const body: TenantResponse = {
          data: await portfolio.addPropertyTenant(
            user,
            parameters.accountId,
            parameters.propertyId,
            parsePropertyTenant(await readJsonObject(request)),
          ),
        };

        return json(body, HttpStatusEnum.CREATED);
      },
      method: HttpMethodEnum.POST,
      pattern: PROPERTY_TENANTS_PATH,
    },
    {
      async handle({ parameters, user }) {
        await portfolio.removePropertyTenant(
          user,
          parameters.accountId,
          parameters.propertyId,
          parameters.tenantId,
        );

        return noContent();
      },
      method: HttpMethodEnum.DELETE,
      pattern: PROPERTY_TENANT_PATH,
    },
  ];

  const tenantRoutes: RouteDefinition[] = [
    {
      async handle({ parameters, url, user }) {
        const body: TenantListResponse = {
          data: await portfolio.listTenants(
            user,
            parameters.accountId,
            readArchived(url),
          ),
          page: LAST_PAGE,
        };

        return json(body);
      },
      method: HttpMethodEnum.GET,
      pattern: TENANTS_PATH,
    },
    {
      async handle({ parameters, request, user }) {
        const body: TenantResponse = {
          data: await portfolio.createTenant(
            user,
            parameters.accountId,
            newTenant(await readJsonObject(request)),
          ),
        };

        return json(body, HttpStatusEnum.CREATED);
      },
      method: HttpMethodEnum.POST,
      pattern: TENANTS_PATH,
    },
    {
      async handle({ parameters, user }) {
        const body: TenantResponse = {
          data: await portfolio.getTenant(
            user,
            parameters.accountId,
            parameters.tenantId,
          ),
        };

        return json(body);
      },
      method: HttpMethodEnum.GET,
      pattern: TENANT_PATH,
    },
    {
      async handle({ parameters, request, user }) {
        const body: TenantResponse = {
          data: await portfolio.updateTenant(
            user,
            parameters.accountId,
            parameters.tenantId,
            parseTenant(await readJsonObject(request), true),
          ),
        };

        return json(body);
      },
      method: HttpMethodEnum.PATCH,
      pattern: TENANT_PATH,
    },
    {
      async handle({ parameters, user }) {
        await portfolio.deleteTenant(
          user,
          parameters.accountId,
          parameters.tenantId,
        );

        return noContent();
      },
      method: HttpMethodEnum.DELETE,
      pattern: TENANT_PATH,
    },
    ...archiveRoutes(TENANT_PATH, ({ parameters, user }, archived) =>
      portfolio.setTenantArchived(
        user,
        parameters.accountId,
        parameters.tenantId,
        archived,
      ),
    ),
  ];

  return createUserRoutes(
    [
      ...propertyRoutes,
      ...roomRoutes,
      ...propertyTenantRoutes,
      ...tenantRoutes,
    ],
    requireUser,
    appOrigin,
    toApiError,
  );
}
