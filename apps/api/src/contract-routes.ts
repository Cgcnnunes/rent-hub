import {
  API_BASE_PATH,
  CONTRACT_AMOUNT_MAXIMUM,
  CONTRACT_SIGNERS_MAXIMUM,
  DATE_LENGTH,
  DEFAULT_NOTICE_REMINDER_DAYS,
  ErrorCodeEnum,
  FieldErrorCodeEnum,
  HttpMethodEnum,
  HttpStatusEnum,
  IDENTIFIER_PATTERN,
  OCCUPANTS_MAXIMUM,
  PetAnswerEnum,
  QueryParameterEnum,
  RENEWAL_MONTHS_MAXIMUM,
} from '@rent-hub/contracts';
import type {
  ContractFields,
  ContractListResponse,
  ContractResponse,
  NonRenewal,
  RenewalConfirmationRequest,
} from '@rent-hub/contracts';

import { accountApiError } from './account-routes.ts';
import { ContractError } from './application/contracts/index.ts';
import type {
  ContractFilter,
  ContractService,
} from './application/contracts/index.ts';
import type { RequireUser } from './auth-routes.ts';
import {
  isContractStatus,
  isDate,
  isNoticeReminderDays,
  isPetAnswer,
  isRentFrequency,
  sortReminderDays,
} from './domain/index.ts';
import {
  apiNotFound,
  conflict,
  contractConflict,
  forbidden,
  malformedRequest,
  validationFailed,
} from './errors.ts';
import type { ApiError } from './errors.ts';
import {
  createReader,
  defined,
  finish,
  optionalNumber,
  optionalText,
  requiredText,
} from './field-reader.ts';
import type { Input, Reader } from './field-reader.ts';
import type { Route } from './handler.ts';
import { readJsonObject } from './request-body.ts';
import { createUserRoutes, json, noContent } from './user-routes.ts';
import type { RouteDefinition, RouteInput } from './user-routes.ts';

const CONTRACTS_PATH = `${API_BASE_PATH}/accounts/:accountId/contracts`;

const CONTRACT_PATH = `${CONTRACTS_PATH}/:contractId`;

const EARLY_END_PATH = `${CONTRACT_PATH}/early-end`;

const RENEWALS_PATH = `${CONTRACT_PATH}/renewals`;

const LATEST_RENEWAL_PATH = `${RENEWALS_PATH}/latest`;

const NON_RENEWAL_PATH = `${CONTRACT_PATH}/non-renewal`;

const IDENTIFIER_MAXIMUM_LENGTH = 64;

const LAST_PAGE = { nextCursor: null };

const CONTRACT_FIELDS = [
  'children',
  'depositAmount',
  'endDate',
  'noticeDeadline',
  'noticeReminderDays',
  'otherAdults',
  'pets',
  'propertyId',
  'renewalMonths',
  'rentAmount',
  'rentFrequency',
  'roomId',
  'startDate',
  'tenantIds',
] as const;

type Service = (
  user: RouteInput['user'],
  accountId: string,
  contractId: string,
) => Promise<unknown>;

function toApiError(error: unknown): ApiError | null {
  if (!(error instanceof ContractError)) return accountApiError(error);

  switch (error.reason) {
    case 'archived':
      return conflict(
        ErrorCodeEnum.ARCHIVED,
        'The property, the room, or a signer is archived or no longer exists.',
      );
    case 'documents':
      return conflict(
        ErrorCodeEnum.DOCUMENTS_ATTACHED,
        'Move or delete the attached documents first.',
      );
    case 'changed':
      return conflict(
        ErrorCodeEnum.CONTRACT_CHANGED,
        'The contract was changed in the meantime. Load it again.',
      );
    case 'conflict':
      return contractConflict(error.conflicts);
    case 'events':
      return conflict(
        ErrorCodeEnum.CONTRACT_HAS_EVENTS,
        'Undo the early end, the non-renewal, and the confirmed renewals first.',
      );
    case 'forbidden':
      return forbidden();
    case 'invalid_field':
      return validationFailed([
        { code: FieldErrorCodeEnum.INVALID, field: error.field ?? '' },
      ]);
    case 'no_renewal':
      return conflict(
        ErrorCodeEnum.NO_PENDING_RENEWAL,
        'This contract has no renewal waiting for a decision.',
      );
    case 'not_deletable':
      return conflict(
        ErrorCodeEnum.CONTRACT_RETAINED,
        'Only draft and cancelled contracts can be deleted.',
      );
    case 'not_found':
      return apiNotFound();
    case 'payments':
      return conflict(
        ErrorCodeEnum.CONTRACT_HAS_PAYMENTS,
        'This contract has rent records, including deleted ones that can still be restored. Remove them first.',
      );
    case 'signed':
      return conflict(
        ErrorCodeEnum.CONTRACT_SIGNED,
        'Return the contract to draft before changing these fields.',
      );
    case 'started':
      return conflict(
        ErrorCodeEnum.CONTRACT_STARTED,
        'A contract that has started cannot be cancelled. Record an early end instead.',
      );
    case 'state':
      return conflict(
        ErrorCodeEnum.CONTRACT_STATE,
        'This action is not available for a contract in this state.',
      );
  }
}

function isIdentifier(value: string): boolean {
  return IDENTIFIER_PATTERN.test(value);
}

function isCount(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= OCCUPANTS_MAXIMUM;
}

function isAmount(value: number): boolean {
  return (
    Number.isInteger(value) && value > 0 && value <= CONTRACT_AMOUNT_MAXIMUM
  );
}

function isRenewalMonths(value: number): boolean {
  return (
    Number.isInteger(value) && value > 0 && value <= RENEWAL_MONTHS_MAXIMUM
  );
}

function requiredDate(reader: Reader, field: string): string | undefined {
  return requiredText(reader, field, DATE_LENGTH, isDate);
}

function optionalDate(
  reader: Reader,
  field: string,
): string | null | undefined {
  return optionalText(reader, field, DATE_LENGTH, isDate);
}

function readPets(reader: Reader): ContractFields['pets'] | undefined {
  const value = reader.input.pets;

  if (value === undefined)
    return reader.partial ? undefined : PetAnswerEnum.UNKNOWN;

  if (value === null) return PetAnswerEnum.UNKNOWN;

  if (!isPetAnswer(value)) {
    reader.problems.push({ code: FieldErrorCodeEnum.INVALID, field: 'pets' });

    return undefined;
  }

  return value;
}

function readFrequency(
  reader: Reader,
): ContractFields['rentFrequency'] | undefined {
  const value = reader.input.rentFrequency;

  if (value === undefined) return reader.partial ? undefined : null;

  if (value === null) return null;

  if (!isRentFrequency(value)) {
    reader.problems.push({
      code: FieldErrorCodeEnum.INVALID,
      field: 'rentFrequency',
    });

    return undefined;
  }

  return value;
}

// A new contract without the field gets the default reminders; an empty list turns them off.
function readReminderDays(reader: Reader): number[] | undefined {
  const field = 'noticeReminderDays';

  const value = reader.input[field];

  if (value === undefined) {
    return reader.partial ? undefined : [...DEFAULT_NOTICE_REMINDER_DAYS];
  }

  if (isNoticeReminderDays(value)) return sortReminderDays(value);

  reader.problems.push({ code: FieldErrorCodeEnum.INVALID, field });

  return undefined;
}

function readTenantIds(reader: Reader): string[] | undefined {
  const field = 'tenantIds';

  const value = reader.input[field];

  if (value === undefined) {
    if (!reader.partial)
      reader.problems.push({ code: FieldErrorCodeEnum.REQUIRED, field });

    return undefined;
  }

  const ids = Array.isArray(value)
    ? value.filter(
        (entry): entry is string =>
          typeof entry === 'string' && isIdentifier(entry),
      )
    : [];

  const isValid =
    Array.isArray(value) &&
    ids.length === value.length &&
    ids.length > 0 &&
    ids.length <= CONTRACT_SIGNERS_MAXIMUM &&
    new Set(ids).size === ids.length;

  if (!isValid) {
    reader.problems.push({ code: FieldErrorCodeEnum.INVALID, field });

    return undefined;
  }

  return ids;
}

function parseContract(
  input: Input,
  partial: boolean,
): Partial<ContractFields> {
  const reader = createReader(input, CONTRACT_FIELDS, partial);

  const changes = defined({
    children: optionalNumber(reader, 'children', isCount),
    depositAmount: optionalNumber(reader, 'depositAmount', isAmount),
    endDate: requiredDate(reader, 'endDate'),
    noticeDeadline: optionalDate(reader, 'noticeDeadline'),
    noticeReminderDays: readReminderDays(reader),
    otherAdults: optionalNumber(reader, 'otherAdults', isCount),
    pets: readPets(reader),
    propertyId: requiredText(
      reader,
      'propertyId',
      IDENTIFIER_MAXIMUM_LENGTH,
      isIdentifier,
    ),
    renewalMonths: optionalNumber(reader, 'renewalMonths', isRenewalMonths),
    rentAmount: optionalNumber(reader, 'rentAmount', isAmount),
    rentFrequency: readFrequency(reader),
    roomId: optionalText(
      reader,
      'roomId',
      IDENTIFIER_MAXIMUM_LENGTH,
      isIdentifier,
    ),
    startDate: requiredDate(reader, 'startDate'),
    tenantIds: readTenantIds(reader),
  });

  finish(reader);

  return changes;
}

function isContractFields(
  value: Partial<ContractFields>,
): value is ContractFields {
  return CONTRACT_FIELDS.every((field) => value[field] !== undefined);
}

function newContract(input: Input): ContractFields {
  const fields = parseContract(input, false);

  if (!isContractFields(fields)) throw malformedRequest();

  return fields;
}

function parseEarlyEnd(input: Input): string {
  const reader = createReader(input, ['date'], false);

  const date = requiredDate(reader, 'date');

  finish(reader);

  if (date === undefined) throw malformedRequest();

  return date;
}

function parseNonRenewal(input: Input): NonRenewal {
  const reader = createReader(
    input,
    ['intendedEndDate', 'noticeSentDate'],
    false,
  );

  const intendedEndDate = requiredDate(reader, 'intendedEndDate');

  const noticeSentDate = requiredDate(reader, 'noticeSentDate');

  finish(reader);

  if (intendedEndDate === undefined || noticeSentDate === undefined) {
    throw malformedRequest();
  }

  return { intendedEndDate, noticeSentDate };
}

// Both fields are optional: without them the contract keeps its renewal length and has no deadline yet.
function parseConfirmation(input: Input): RenewalConfirmationRequest {
  const reader = createReader(
    input,
    ['noticeDeadline', 'renewalMonths'],
    false,
  );

  const terms: RenewalConfirmationRequest = {
    noticeDeadline: optionalDate(reader, 'noticeDeadline'),
  };

  if (Object.hasOwn(input, 'renewalMonths')) {
    terms.renewalMonths = optionalNumber(
      reader,
      'renewalMonths',
      isRenewalMonths,
    );
  }

  finish(reader);

  return terms;
}

function readFilter(url: URL): ContractFilter {
  for (const name of url.searchParams.keys()) {
    const isKnown =
      name === QueryParameterEnum.PROPERTY_ID ||
      name === QueryParameterEnum.STATUS;

    if (!isKnown || url.searchParams.getAll(name).length > 1) {
      throw malformedRequest();
    }
  }

  const propertyId = url.searchParams.get(QueryParameterEnum.PROPERTY_ID);

  const status = url.searchParams.get(QueryParameterEnum.STATUS);

  if (propertyId !== null && !isIdentifier(propertyId)) {
    throw malformedRequest();
  }

  if (status !== null && !isContractStatus(status)) throw malformedRequest();

  return { propertyId, status };
}

// A request with no body is read as an empty object, for actions that need no details.
async function readOptionalObject(request: Request): Promise<Input> {
  return request.body ? readJsonObject(request) : {};
}

export function createContractRoutes(
  contracts: ContractService,
  requireUser: RequireUser,
  appOrigin: string,
): Route {
  function action(
    method: string,
    pattern: string,
    run: Service,
  ): RouteDefinition {
    return {
      async handle({ parameters, user }) {
        const data = await run(
          user,
          parameters.accountId,
          parameters.contractId,
        );

        return json({ data });
      },
      method,
      pattern,
    };
  }

  const routes: RouteDefinition[] = [
    {
      async handle({ parameters, url, user }) {
        const body: ContractListResponse = {
          data: await contracts.list(
            user,
            parameters.accountId,
            readFilter(url),
          ),
          page: LAST_PAGE,
        };

        return json(body);
      },
      method: HttpMethodEnum.GET,
      pattern: CONTRACTS_PATH,
    },
    {
      async handle({ parameters, request, user }) {
        const body: ContractResponse = {
          data: await contracts.create(
            user,
            parameters.accountId,
            newContract(await readJsonObject(request)),
          ),
        };

        return json(body, HttpStatusEnum.CREATED);
      },
      method: HttpMethodEnum.POST,
      pattern: CONTRACTS_PATH,
    },
    action(HttpMethodEnum.GET, CONTRACT_PATH, contracts.get),
    {
      async handle({ parameters, request, user }) {
        const body: ContractResponse = {
          data: await contracts.update(
            user,
            parameters.accountId,
            parameters.contractId,
            parseContract(await readJsonObject(request), true),
          ),
        };

        return json(body);
      },
      method: HttpMethodEnum.PATCH,
      pattern: CONTRACT_PATH,
    },
    {
      async handle({ parameters, user }) {
        await contracts.remove(
          user,
          parameters.accountId,
          parameters.contractId,
        );

        return noContent();
      },
      method: HttpMethodEnum.DELETE,
      pattern: CONTRACT_PATH,
    },
    action(HttpMethodEnum.POST, `${CONTRACT_PATH}/sign`, contracts.sign),
    action(
      HttpMethodEnum.POST,
      `${CONTRACT_PATH}/return-to-draft`,
      contracts.returnToDraft,
    ),
    action(HttpMethodEnum.POST, `${CONTRACT_PATH}/cancel`, contracts.cancel),
    {
      async handle({ parameters, request, user }) {
        const body: ContractResponse = {
          data: await contracts.setEarlyEnd(
            user,
            parameters.accountId,
            parameters.contractId,
            parseEarlyEnd(await readJsonObject(request)),
          ),
        };

        return json(body);
      },
      method: HttpMethodEnum.PUT,
      pattern: EARLY_END_PATH,
    },
    action(HttpMethodEnum.DELETE, EARLY_END_PATH, contracts.removeEarlyEnd),
    {
      async handle({ parameters, request, user }) {
        const body: ContractResponse = {
          data: await contracts.confirmRenewal(
            user,
            parameters.accountId,
            parameters.contractId,
            parseConfirmation(await readOptionalObject(request)),
          ),
        };

        return json(body, HttpStatusEnum.CREATED);
      },
      method: HttpMethodEnum.POST,
      pattern: RENEWALS_PATH,
    },
    action(HttpMethodEnum.DELETE, LATEST_RENEWAL_PATH, contracts.undoRenewal),
    {
      async handle({ parameters, request, user }) {
        const body: ContractResponse = {
          data: await contracts.recordNonRenewal(
            user,
            parameters.accountId,
            parameters.contractId,
            parseNonRenewal(await readJsonObject(request)),
          ),
        };

        return json(body);
      },
      method: HttpMethodEnum.PUT,
      pattern: NON_RENEWAL_PATH,
    },
    action(HttpMethodEnum.DELETE, NON_RENEWAL_PATH, contracts.removeNonRenewal),
  ];

  return createUserRoutes(routes, requireUser, appOrigin, toApiError);
}
