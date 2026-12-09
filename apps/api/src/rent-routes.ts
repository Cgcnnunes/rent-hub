import {
  API_BASE_PATH,
  CONTRACT_AMOUNT_MAXIMUM,
  DEPOSIT_MOVEMENT_KINDS,
  ErrorCodeEnum,
  FIRST_DUE_MONTH,
  FieldErrorCodeEnum,
  HttpHeaderEnum,
  HttpMethodEnum,
  HttpStatusEnum,
  IDEMPOTENCY_KEY_PATTERN,
  QueryParameterEnum,
  RECEIPT_ALLOCATIONS_MAXIMUM,
  RENT_NOTE_MAXIMUM_LENGTH,
  RequestFieldEnum,
  SCHEDULE_ENTRIES_MAXIMUM,
} from '@rent-hub/contracts';
import type {
  AllocationRequest,
  AllocationSuggestionResponse,
  DatePeriod,
  DepositMovementFields,
  DepositMovementKind,
  ExpectedRentFields,
  RentChangeFields,
  RentChangePreviewResponse,
  RentGenerationPreviewResponse,
  RentGenerationResponse,
  RentHistoryResponse,
  RentLedger,
  RentLedgerResponse,
  RentOverviewResponse,
  RentReceiptFields,
  RentReductionFields,
  RentScheduleRequest,
} from '@rent-hub/contracts';

import { accountApiError } from './account-routes.ts';
import type { DepositChanges } from './application/rent/deposit-operations.ts';
import { RentError } from './application/rent/rent-service.ts';
import type {
  RentService,
  SuggestionQuery,
} from './application/rent/rent-service.ts';
import type { RequireUser } from './auth-routes.ts';
import { isDate, isRentFrequency } from './domain/contracts.ts';
import { isPaymentMethod } from './domain/rent.ts';
import {
  apiNotFound,
  conflict,
  depositBalanceNegative,
  forbidden,
  malformedRequest,
  validationFailed,
} from './errors.ts';
import type { ApiError } from './errors.ts';
import {
  IDENTIFIER_PATTERN,
  createReader,
  defined,
  finish,
  optionalText,
  requiredText,
} from './field-reader.ts';
import type { Input, Reader } from './field-reader.ts';
import type { Route } from './handler.ts';
import { readJsonObject } from './request-body.ts';
import { createUserRoutes, json, noContent } from './user-routes.ts';
import type { RouteDefinition, RouteInput } from './user-routes.ts';

const ACCOUNT_PATH = `${API_BASE_PATH}/accounts/:accountId`;

const OVERVIEW_PATH = `${ACCOUNT_PATH}/rent`;

const LEDGER_PATH = `${ACCOUNT_PATH}/contracts/:contractId/rent`;

const HISTORY_PATH = `${LEDGER_PATH}/history`;

const SUGGESTION_PATH = `${LEDGER_PATH}/allocation-suggestion`;

const REENABLE_PATH = `${LEDGER_PATH}/suppressed-periods/re-enable`;

const SCHEDULE_PATH = `${LEDGER_PATH}/schedule`;

const SCHEDULE_PREVIEW_PATH = `${SCHEDULE_PATH}/preview`;

const CONTRACT_EXPECTED_PATH = `${ACCOUNT_PATH}/contracts/:contractId/expected-rents`;

const EXPECTED_PATH = `${ACCOUNT_PATH}/expected-rents/:expectedRentId`;

const EXPECTED_REDUCTIONS_PATH = `${EXPECTED_PATH}/reductions`;

const REDUCTION_PATH = `${ACCOUNT_PATH}/rent-reductions/:reductionId`;

const CONTRACT_RECEIPTS_PATH = `${ACCOUNT_PATH}/contracts/:contractId/rent-receipts`;

const RECEIPT_PATH = `${ACCOUNT_PATH}/rent-receipts/:receiptId`;

const CONTRACT_DEPOSITS_PATH = `${ACCOUNT_PATH}/contracts/:contractId/deposit-movements`;

const DEPOSIT_PATH = `${ACCOUNT_PATH}/deposit-movements/:movementId`;

const CONTRACT_RENT_CHANGES_PATH = `${ACCOUNT_PATH}/contracts/:contractId/rent-changes`;

const RENT_CHANGE_PATH = `${ACCOUNT_PATH}/rent-changes/:rentChangeId`;

const RENT_CHANGE_PREVIEW_PATH = `${RENT_CHANGE_PATH}/preview`;

const RENT_CHANGE_APPLY_PATH = `${RENT_CHANGE_PATH}/apply`;

const RENT_CHANGE_CANCEL_PATH = `${RENT_CHANGE_PATH}/cancel`;

const AMOUNT_PARAMETER = 'amount';

const CONFIRMED_BALANCE = 'confirmedBalance';

const SIGNED_NUMBER_PATTERN = /^-?[0-9]{1,10}$/;

const DEPOSIT_FIELDS = ['amount', 'date', 'explanation', 'kind'] as const;

const DEPOSIT_CHANGE_FIELDS = ['amount', 'date', 'explanation'];

const RENT_CHANGE_FIELDS = [
  'effectiveDate',
  'newAmount',
  'note',
  'noticeSentDate',
] as const;

const DATE_LENGTH = 10;

const WHOLE_NUMBER_PATTERN = /^[0-9]{1,9}$/;

const LAST_PAGE = { nextCursor: null };

const EXPECTED_FIELDS = [
  'amount',
  'dueDate',
  'note',
  'periodEnd',
  'periodStart',
] as const;

const RECEIPT_FIELDS = ['amount', 'method', 'note', 'receivedDate'] as const;

const ALLOCATION_FIELDS = ['amount', 'expectedRentId'];

const REDUCTION_FIELDS = ['amount', 'explanation'] as const;

const PERIOD_FIELDS = ['periodEnd', 'periodStart'];

const SCHEDULE_FIELDS = [
  'amount',
  'automatic',
  'dueDay',
  'dueMonth',
  'dueWeekday',
  'firstPeriodAmount',
  'frequency',
  'lastPeriodAmount',
];

function toApiError(error: unknown): ApiError | null {
  if (!(error instanceof RentError)) return accountApiError(error);

  switch (error.reason) {
    case 'allocation_too_large':
      return conflict(
        ErrorCodeEnum.ALLOCATION_TOO_LARGE,
        'An allocation is greater than what that rent still owes.',
      );
    case 'allocations_exceed_receipt':
      return conflict(
        ErrorCodeEnum.ALLOCATIONS_EXCEED_RECEIPT,
        'The allocations add up to more than the receipt. Review them and send the new list.',
      );
    case 'below_settled':
      return conflict(
        ErrorCodeEnum.AMOUNT_BELOW_SETTLED,
        'The amount cannot be lower than what receipts and reductions already settle.',
      );
    case 'changed':
      return conflict(
        ErrorCodeEnum.RENT_CHANGED,
        'The rent records of this contract were changed in the meantime. Load them again.',
      );
    case 'contract_state':
      return conflict(
        ErrorCodeEnum.CONTRACT_NOT_SIGNED,
        'Rent can be recorded only for a signed contract.',
      );
    case 'forbidden':
      return forbidden();
    case 'has_activity':
      return conflict(
        ErrorCodeEnum.RENT_HAS_ACTIVITY,
        'Remove the allocations and the reductions of this rent first.',
      );
    case 'invalid_field':
      return validationFailed([
        { code: FieldErrorCodeEnum.INVALID, field: error.field ?? '' },
      ]);
    case 'key_reused':
      return conflict(
        ErrorCodeEnum.IDEMPOTENCY_KEY_REUSED,
        'This request key was already used for a different request.',
      );
    case 'negative_balance':
      return error.balances === null
        ? conflict(
            ErrorCodeEnum.DEPOSIT_BALANCE_NEGATIVE,
            'Confirm the resulting balance.',
          )
        : depositBalanceNegative(error.balances);
    case 'no_schedule':
    case 'not_found':
      return apiNotFound();
    case 'period_deleted':
      return conflict(
        ErrorCodeEnum.RENT_PERIOD_DELETED,
        'A deleted rent entry for this period can still be restored. Restore it instead.',
      );
    case 'period_suppressed':
      return conflict(
        ErrorCodeEnum.RENT_PERIOD_SUPPRESSED,
        'The rent entry of this period was deleted for good. Re-enable the period first.',
      );
    case 'period_taken':
      return conflict(
        ErrorCodeEnum.RENT_PERIOD_TAKEN,
        'This contract already has a rent entry for this period.',
      );
    case 'preview_outdated':
      return conflict(
        ErrorCodeEnum.RENT_CHANGE_PREVIEW_OUTDATED,
        'The rent entries this change would rewrite are no longer the ones shown. Load the preview again.',
      );
    case 'rent_change_date_taken':
      return conflict(
        ErrorCodeEnum.RENT_CHANGE_DATE_TAKEN,
        'This contract already has a rent change for this date.',
      );
    case 'rent_change_state':
      return conflict(
        ErrorCodeEnum.RENT_CHANGE_NOT_PROPOSED,
        'Only a proposed rent change can be changed, applied, or cancelled.',
      );
    case 'receipt_allocated':
      return conflict(
        ErrorCodeEnum.RECEIPT_ALLOCATED,
        'Remove the allocations of this receipt first.',
      );
    case 'reduction_too_large':
      return conflict(
        ErrorCodeEnum.REDUCTION_TOO_LARGE,
        'The reduction is greater than what this rent still owes.',
      );
    case 'schedule_too_long':
      return conflict(
        ErrorCodeEnum.RENT_SCHEDULE_TOO_LONG,
        'This schedule has too many periods for the contract. Choose a longer frequency.',
      );
  }
}

function isAmount(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value > 0 &&
    value <= CONTRACT_AMOUNT_MAXIMUM
  );
}

function amountField(reader: Reader, field: string): number | undefined {
  const value = reader.input[field];

  if (value === undefined || value === null) {
    if (value === null || !reader.partial) {
      reader.problems.push({ code: FieldErrorCodeEnum.REQUIRED, field });
    }

    return undefined;
  }

  if (!isAmount(value)) {
    reader.problems.push({ code: FieldErrorCodeEnum.INVALID, field });

    return undefined;
  }

  return value;
}

function requiredAmount(reader: Reader): number | undefined {
  return amountField(reader, AMOUNT_PARAMETER);
}

function requiredDate(reader: Reader, field: string): string | undefined {
  return requiredText(reader, field, DATE_LENGTH, isDate);
}

function note(reader: Reader): string | null | undefined {
  return optionalText(reader, 'note', RENT_NOTE_MAXIMUM_LENGTH);
}

function parseExpected(
  input: Input,
  partial: boolean,
): Partial<ExpectedRentFields> {
  const reader = createReader(input, EXPECTED_FIELDS, partial);

  const changes = defined({
    amount: requiredAmount(reader),
    dueDate: requiredDate(reader, 'dueDate'),
    note: note(reader),
    periodEnd: requiredDate(reader, 'periodEnd'),
    periodStart: requiredDate(reader, 'periodStart'),
  });

  finish(reader);

  return changes;
}

function isExpectedFields(
  value: Partial<ExpectedRentFields>,
): value is ExpectedRentFields {
  return EXPECTED_FIELDS.every((field) => value[field] !== undefined);
}

function readMethod(reader: Reader): RentReceiptFields['method'] | undefined {
  const value = reader.input.method;

  if (value === undefined) return reader.partial ? undefined : null;

  if (value === null) return null;

  if (!isPaymentMethod(value)) {
    reader.problems.push({ code: FieldErrorCodeEnum.INVALID, field: 'method' });

    return undefined;
  }

  return value;
}

function isObject(value: unknown): value is Input {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isAllocation(value: unknown): value is AllocationRequest {
  return (
    isObject(value) &&
    Object.keys(value).every((field) => ALLOCATION_FIELDS.includes(field)) &&
    isAmount(value.amount) &&
    typeof value.expectedRentId === 'string' &&
    IDENTIFIER_PATTERN.test(value.expectedRentId)
  );
}

// Null means the request says nothing about allocations, so a change leaves them as they are.
function readAllocations(reader: Reader): AllocationRequest[] | null {
  const value = reader.input[RequestFieldEnum.ALLOCATIONS];

  if (value === undefined) return null;

  const isValid =
    Array.isArray(value) &&
    value.length <= RECEIPT_ALLOCATIONS_MAXIMUM &&
    value.every(isAllocation);

  if (!isValid) {
    reader.problems.push({
      code: FieldErrorCodeEnum.INVALID,
      field: RequestFieldEnum.ALLOCATIONS,
    });

    return null;
  }

  return value.map((allocation) => ({
    amount: allocation.amount,
    expectedRentId: allocation.expectedRentId,
  }));
}

interface ParsedReceipt {
  allocations: AllocationRequest[] | null;
  fields: Partial<RentReceiptFields>;
}

function parseReceipt(input: Input, partial: boolean): ParsedReceipt {
  const reader = createReader(
    input,
    [...RECEIPT_FIELDS, RequestFieldEnum.ALLOCATIONS],
    partial,
  );

  const fields = defined({
    amount: requiredAmount(reader),
    method: readMethod(reader),
    note: note(reader),
    receivedDate: requiredDate(reader, 'receivedDate'),
  });

  const allocations = readAllocations(reader);

  finish(reader);

  return { allocations, fields };
}

function isReceiptFields(
  value: Partial<RentReceiptFields>,
): value is RentReceiptFields {
  return RECEIPT_FIELDS.every((field) => value[field] !== undefined);
}

function parseReduction(
  input: Input,
  partial: boolean,
): Partial<RentReductionFields> {
  const reader = createReader(input, REDUCTION_FIELDS, partial);

  const changes = defined({
    amount: requiredAmount(reader),
    explanation: requiredText(reader, 'explanation', RENT_NOTE_MAXIMUM_LENGTH),
  });

  finish(reader);

  return changes;
}

function isReductionFields(
  value: Partial<RentReductionFields>,
): value is RentReductionFields {
  return REDUCTION_FIELDS.every((field) => value[field] !== undefined);
}

function parsePeriod(input: Input): DatePeriod {
  const reader = createReader(input, PERIOD_FIELDS, false);

  const endDate = requiredDate(reader, 'periodEnd');

  const startDate = requiredDate(reader, 'periodStart');

  finish(reader);

  if (endDate === undefined || startDate === undefined) {
    throw malformedRequest();
  }

  return { endDate, startDate };
}

// A whole number, or null when the field is absent. The schedule rules check its range.
function optionalWhole(reader: Reader, field: string): number | null {
  const value = reader.input[field];

  if (value === undefined || value === null) return null;

  if (typeof value !== 'number' || !Number.isInteger(value)) {
    reader.problems.push({ code: FieldErrorCodeEnum.INVALID, field });

    return null;
  }

  return value;
}

function optionalAmount(reader: Reader, field: string): number | null {
  const value = reader.input[field];

  if (value === undefined || value === null) return null;

  if (!isAmount(value)) {
    reader.problems.push({ code: FieldErrorCodeEnum.INVALID, field });

    return null;
  }

  return value;
}

function readAutomatic(reader: Reader, isRequired: boolean): boolean {
  const value = reader.input[RequestFieldEnum.AUTOMATIC];

  if (typeof value === 'boolean') return value;

  if (value !== undefined || isRequired) {
    reader.problems.push({
      code:
        value === undefined
          ? FieldErrorCodeEnum.REQUIRED
          : FieldErrorCodeEnum.INVALID,
      field: RequestFieldEnum.AUTOMATIC,
    });
  }

  return false;
}

function parseSchedule(input: Input): RentScheduleRequest {
  const reader = createReader(input, SCHEDULE_FIELDS, false);

  const amount = requiredAmount(reader);

  const { frequency } = reader.input;

  if (!isRentFrequency(frequency)) {
    reader.problems.push({
      code:
        frequency === undefined
          ? FieldErrorCodeEnum.REQUIRED
          : FieldErrorCodeEnum.INVALID,
      field: 'frequency',
    });
  }

  const request = {
    automatic: readAutomatic(reader, false),
    dueDay: optionalWhole(reader, 'dueDay'),
    dueMonth: optionalWhole(reader, 'dueMonth') ?? FIRST_DUE_MONTH,
    dueWeekday: optionalWhole(reader, 'dueWeekday'),
    firstPeriodAmount: optionalAmount(reader, 'firstPeriodAmount'),
    lastPeriodAmount: optionalAmount(reader, 'lastPeriodAmount'),
  };

  finish(reader);

  if (amount === undefined || !isRentFrequency(frequency)) {
    throw malformedRequest();
  }

  return { ...request, amount, frequency };
}

function parseAutomatic(input: Input): boolean {
  const reader = createReader(input, [RequestFieldEnum.AUTOMATIC], false);

  const automatic = readAutomatic(reader, true);

  finish(reader);

  return automatic;
}

function isDepositKind(value: unknown): value is DepositMovementKind {
  return DEPOSIT_MOVEMENT_KINDS.some((kind) => kind === value);
}

// The negative balance the landlord saw and accepted, or null when none was confirmed.
function readConfirmedBalance(reader: Reader): number | null {
  const value = reader.input[CONFIRMED_BALANCE];

  if (value === undefined || value === null) return null;

  if (typeof value !== 'number' || !Number.isInteger(value)) {
    reader.problems.push({
      code: FieldErrorCodeEnum.INVALID,
      field: CONFIRMED_BALANCE,
    });

    return null;
  }

  return value;
}

function explanation(reader: Reader): string | null | undefined {
  return optionalText(reader, 'explanation', RENT_NOTE_MAXIMUM_LENGTH);
}

interface ParsedDeposit<Fields> {
  confirmedBalance: number | null;
  fields: Fields;
}

function parseDeposit(input: Input): ParsedDeposit<DepositMovementFields> {
  const reader = createReader(
    input,
    [...DEPOSIT_FIELDS, CONFIRMED_BALANCE],
    false,
  );

  const amount = requiredAmount(reader);

  const date = requiredDate(reader, 'date');

  const { kind } = reader.input;

  if (!isDepositKind(kind)) {
    reader.problems.push({
      code:
        kind === undefined
          ? FieldErrorCodeEnum.REQUIRED
          : FieldErrorCodeEnum.INVALID,
      field: 'kind',
    });
  }

  const text = explanation(reader) ?? null;

  const confirmedBalance = readConfirmedBalance(reader);

  finish(reader);

  if (amount === undefined || date === undefined || !isDepositKind(kind)) {
    throw malformedRequest();
  }

  return {
    confirmedBalance,
    fields: { amount, date, explanation: text, kind },
  };
}

function parseDepositChange(input: Input): ParsedDeposit<DepositChanges> {
  const reader = createReader(
    input,
    [...DEPOSIT_CHANGE_FIELDS, CONFIRMED_BALANCE],
    true,
  );

  const fields = defined({
    amount: requiredAmount(reader),
    date: requiredDate(reader, 'date'),
    explanation: explanation(reader),
  });

  const confirmedBalance = readConfirmedBalance(reader);

  finish(reader);

  return { confirmedBalance, fields };
}

// A deletion carries the accepted balance in the address, because it has no body.
function confirmedBalanceOf(url: URL): number | null {
  for (const name of url.searchParams.keys()) {
    if (
      name !== CONFIRMED_BALANCE ||
      url.searchParams.getAll(name).length > 1
    ) {
      throw malformedRequest();
    }
  }

  const value = url.searchParams.get(CONFIRMED_BALANCE);

  if (value === null) return null;

  if (!SIGNED_NUMBER_PATTERN.test(value)) throw malformedRequest();

  return Number(value);
}

function parseRentChange(
  input: Input,
  partial: boolean,
): Partial<RentChangeFields> {
  const reader = createReader(input, RENT_CHANGE_FIELDS, partial);

  const changes = defined({
    effectiveDate: requiredDate(reader, 'effectiveDate'),
    newAmount: amountField(reader, 'newAmount'),
    note: note(reader),
    noticeSentDate: optionalText(reader, 'noticeSentDate', DATE_LENGTH, isDate),
  });

  finish(reader);

  return changes;
}

function isRentChangeFields(
  value: Partial<RentChangeFields>,
): value is RentChangeFields {
  return RENT_CHANGE_FIELDS.every((field) => value[field] !== undefined);
}

// The entries the landlord saw in the preview and agreed to rewrite.
function parseConfirmedEntries(input: Input): string[] {
  const reader = createReader(
    input,
    [RequestFieldEnum.EXPECTED_RENT_IDS],
    false,
  );

  const value = reader.input[RequestFieldEnum.EXPECTED_RENT_IDS];

  const isList =
    Array.isArray(value) &&
    value.length <= SCHEDULE_ENTRIES_MAXIMUM &&
    value.every((id) => typeof id === 'string' && IDENTIFIER_PATTERN.test(id));

  if (!isList) {
    reader.problems.push({
      code:
        value === undefined
          ? FieldErrorCodeEnum.REQUIRED
          : FieldErrorCodeEnum.INVALID,
      field: RequestFieldEnum.EXPECTED_RENT_IDS,
    });
  }

  finish(reader);

  return isList ? value.map(String) : [];
}

// The key a client sends so that a repeated request records money only once.
function requestKey(request: Request): string | null {
  const key = request.headers.get(HttpHeaderEnum.IDEMPOTENCY_KEY);

  if (key !== null && !IDEMPOTENCY_KEY_PATTERN.test(key)) {
    throw malformedRequest();
  }

  return key;
}

// Either the amount to place, or the receipt whose amount is to be placed again.
function readSuggestion(url: URL): SuggestionQuery {
  for (const name of url.searchParams.keys()) {
    const isKnown =
      name === AMOUNT_PARAMETER || name === QueryParameterEnum.RECEIPT_ID;

    if (!isKnown || url.searchParams.getAll(name).length > 1) {
      throw malformedRequest();
    }
  }

  const amount = url.searchParams.get(AMOUNT_PARAMETER);

  const receiptId = url.searchParams.get(QueryParameterEnum.RECEIPT_ID);

  if (amount === null && receiptId === null) throw malformedRequest();

  if (amount !== null && !WHOLE_NUMBER_PATTERN.test(amount)) {
    throw malformedRequest();
  }

  if (receiptId !== null && !IDENTIFIER_PATTERN.test(receiptId)) {
    throw malformedRequest();
  }

  return { amount: amount === null ? null : Number(amount), receiptId };
}

function ledger(data: RentLedger, status?: number): Response {
  const body: RentLedgerResponse = { data };

  return json(body, status);
}

export function createRentRoutes(
  rent: RentService,
  requireUser: RequireUser,
  appOrigin: string,
): Route {
  async function body({ request }: RouteInput): Promise<Input> {
    return readJsonObject(request);
  }

  const routes: RouteDefinition[] = [
    {
      async handle({ parameters, user }) {
        const response: RentOverviewResponse = {
          data: await rent.overview(user, parameters.accountId),
          page: LAST_PAGE,
        };

        return json(response);
      },
      method: HttpMethodEnum.GET,
      pattern: OVERVIEW_PATH,
    },
    {
      async handle({ parameters, user }) {
        return ledger(
          await rent.get(user, parameters.accountId, parameters.contractId),
        );
      },
      method: HttpMethodEnum.GET,
      pattern: LEDGER_PATH,
    },
    {
      async handle({ parameters, user }) {
        const response: RentHistoryResponse = {
          data: await rent.history(
            user,
            parameters.accountId,
            parameters.contractId,
          ),
          page: LAST_PAGE,
        };

        return json(response);
      },
      method: HttpMethodEnum.GET,
      pattern: HISTORY_PATH,
    },
    {
      async handle({ parameters, url, user }) {
        const response: AllocationSuggestionResponse = {
          data: await rent.suggest(
            user,
            parameters.accountId,
            parameters.contractId,
            readSuggestion(url),
          ),
        };

        return json(response);
      },
      method: HttpMethodEnum.GET,
      pattern: SUGGESTION_PATH,
    },
    {
      async handle(input) {
        const { parameters, user } = input;

        return ledger(
          await rent.reenablePeriod(
            user,
            parameters.accountId,
            parameters.contractId,
            parsePeriod(await body(input)),
          ),
        );
      },
      method: HttpMethodEnum.POST,
      pattern: REENABLE_PATH,
    },
    {
      async handle(input) {
        const { parameters, user } = input;

        const response: RentGenerationPreviewResponse = {
          data: await rent.previewGeneration(
            user,
            parameters.accountId,
            parameters.contractId,
            parseSchedule(await body(input)),
          ),
        };

        return json(response);
      },
      method: HttpMethodEnum.POST,
      pattern: SCHEDULE_PREVIEW_PATH,
    },
    {
      async handle(input) {
        const { parameters, user } = input;

        const response: RentGenerationResponse = {
          data: await rent.generate(
            user,
            parameters.accountId,
            parameters.contractId,
            parseSchedule(await body(input)),
          ),
        };

        return json(response);
      },
      method: HttpMethodEnum.POST,
      pattern: SCHEDULE_PATH,
    },
    {
      async handle(input) {
        const { parameters, user } = input;

        return ledger(
          await rent.setScheduleAutomatic(
            user,
            parameters.accountId,
            parameters.contractId,
            parseAutomatic(await body(input)),
          ),
        );
      },
      method: HttpMethodEnum.PATCH,
      pattern: SCHEDULE_PATH,
    },
    {
      async handle(input) {
        const { parameters, user } = input;

        const fields = parseExpected(await body(input), false);

        if (!isExpectedFields(fields)) throw malformedRequest();

        return ledger(
          await rent.createExpected(
            user,
            parameters.accountId,
            parameters.contractId,
            fields,
          ),
          HttpStatusEnum.CREATED,
        );
      },
      method: HttpMethodEnum.POST,
      pattern: CONTRACT_EXPECTED_PATH,
    },
    {
      async handle(input) {
        const { parameters, user } = input;

        return ledger(
          await rent.updateExpected(
            user,
            parameters.accountId,
            parameters.expectedRentId,
            parseExpected(await body(input), true),
          ),
        );
      },
      method: HttpMethodEnum.PATCH,
      pattern: EXPECTED_PATH,
    },
    {
      async handle({ parameters, user }) {
        await rent.removeExpected(
          user,
          parameters.accountId,
          parameters.expectedRentId,
        );

        return noContent();
      },
      method: HttpMethodEnum.DELETE,
      pattern: EXPECTED_PATH,
    },
    {
      async handle(input) {
        const { parameters, user } = input;

        const fields = parseReduction(await body(input), false);

        if (!isReductionFields(fields)) throw malformedRequest();

        return ledger(
          await rent.addReduction(
            user,
            parameters.accountId,
            parameters.expectedRentId,
            fields,
            requestKey(input.request),
          ),
          HttpStatusEnum.CREATED,
        );
      },
      method: HttpMethodEnum.POST,
      pattern: EXPECTED_REDUCTIONS_PATH,
    },
    {
      async handle(input) {
        const { parameters, user } = input;

        return ledger(
          await rent.updateReduction(
            user,
            parameters.accountId,
            parameters.reductionId,
            parseReduction(await body(input), true),
          ),
        );
      },
      method: HttpMethodEnum.PATCH,
      pattern: REDUCTION_PATH,
    },
    {
      async handle({ parameters, user }) {
        return ledger(
          await rent.removeReduction(
            user,
            parameters.accountId,
            parameters.reductionId,
          ),
        );
      },
      method: HttpMethodEnum.DELETE,
      pattern: REDUCTION_PATH,
    },
    {
      async handle(input) {
        const { parameters, user } = input;

        const { allocations, fields } = parseReceipt(await body(input), false);

        if (!isReceiptFields(fields)) throw malformedRequest();

        return ledger(
          await rent.createReceipt(
            user,
            parameters.accountId,
            parameters.contractId,
            fields,
            allocations ?? [],
            requestKey(input.request),
          ),
          HttpStatusEnum.CREATED,
        );
      },
      method: HttpMethodEnum.POST,
      pattern: CONTRACT_RECEIPTS_PATH,
    },
    {
      async handle(input) {
        const { parameters, user } = input;

        const { allocations, fields } = parseReceipt(await body(input), true);

        return ledger(
          await rent.updateReceipt(
            user,
            parameters.accountId,
            parameters.receiptId,
            fields,
            allocations,
          ),
        );
      },
      method: HttpMethodEnum.PATCH,
      pattern: RECEIPT_PATH,
    },
    {
      async handle({ parameters, user }) {
        await rent.removeReceipt(
          user,
          parameters.accountId,
          parameters.receiptId,
        );

        return noContent();
      },
      method: HttpMethodEnum.DELETE,
      pattern: RECEIPT_PATH,
    },
    {
      async handle(input) {
        const { parameters, user } = input;

        const { confirmedBalance, fields } = parseDeposit(await body(input));

        return ledger(
          await rent.addDeposit(
            user,
            parameters.accountId,
            parameters.contractId,
            fields,
            confirmedBalance,
            requestKey(input.request),
          ),
          HttpStatusEnum.CREATED,
        );
      },
      method: HttpMethodEnum.POST,
      pattern: CONTRACT_DEPOSITS_PATH,
    },
    {
      async handle(input) {
        const { parameters, user } = input;

        const { confirmedBalance, fields } = parseDepositChange(
          await body(input),
        );

        return ledger(
          await rent.updateDeposit(
            user,
            parameters.accountId,
            parameters.movementId,
            fields,
            confirmedBalance,
          ),
        );
      },
      method: HttpMethodEnum.PATCH,
      pattern: DEPOSIT_PATH,
    },
    {
      async handle({ parameters, url, user }) {
        await rent.removeDeposit(
          user,
          parameters.accountId,
          parameters.movementId,
          confirmedBalanceOf(url),
        );

        return noContent();
      },
      method: HttpMethodEnum.DELETE,
      pattern: DEPOSIT_PATH,
    },
    {
      async handle(input) {
        const { parameters, user } = input;

        const fields = parseRentChange(await body(input), false);

        if (!isRentChangeFields(fields)) throw malformedRequest();

        return ledger(
          await rent.proposeRentChange(
            user,
            parameters.accountId,
            parameters.contractId,
            fields,
          ),
          HttpStatusEnum.CREATED,
        );
      },
      method: HttpMethodEnum.POST,
      pattern: CONTRACT_RENT_CHANGES_PATH,
    },
    {
      async handle(input) {
        const { parameters, user } = input;

        return ledger(
          await rent.updateRentChange(
            user,
            parameters.accountId,
            parameters.rentChangeId,
            parseRentChange(await body(input), true),
          ),
        );
      },
      method: HttpMethodEnum.PATCH,
      pattern: RENT_CHANGE_PATH,
    },
    {
      async handle({ parameters, user }) {
        const response: RentChangePreviewResponse = {
          data: await rent.previewRentChange(
            user,
            parameters.accountId,
            parameters.rentChangeId,
          ),
        };

        return json(response);
      },
      method: HttpMethodEnum.GET,
      pattern: RENT_CHANGE_PREVIEW_PATH,
    },
    {
      async handle(input) {
        const { parameters, user } = input;

        return ledger(
          await rent.applyRentChange(
            user,
            parameters.accountId,
            parameters.rentChangeId,
            parseConfirmedEntries(await body(input)),
          ),
        );
      },
      method: HttpMethodEnum.POST,
      pattern: RENT_CHANGE_APPLY_PATH,
    },
    {
      async handle({ parameters, user }) {
        return ledger(
          await rent.cancelRentChange(
            user,
            parameters.accountId,
            parameters.rentChangeId,
          ),
        );
      },
      method: HttpMethodEnum.POST,
      pattern: RENT_CHANGE_CANCEL_PATH,
    },
  ];

  return createUserRoutes(routes, requireUser, appOrigin, toApiError);
}
