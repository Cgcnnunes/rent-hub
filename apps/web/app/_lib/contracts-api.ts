import {
  CONTRACT_CURRENCY,
  CONTRACT_STATUSES,
  PET_ANSWERS,
  RENEWAL_STATES,
  RENT_FREQUENCIES,
} from '@rent-hub/contracts';
import type {
  Contract,
  ContractFields,
  ContractParty,
  ContractPeriod,
  ContractRenewal,
  ContractRequest,
  DatePeriod,
  NonRenewal,
  RenewalConfirmationRequest,
  RentFrequency,
} from '@rent-hub/contracts';

import { apiRequest, dataOf, isObject, parseNothing } from './api';
import type { ApiResult } from './api';

const GET_METHOD = 'GET';

const POST_METHOD = 'POST';

const PATCH_METHOD = 'PATCH';

const PUT_METHOD = 'PUT';

const DELETE_METHOD = 'DELETE';

export const CONTRACT_ARCHIVED_CODE = 'ARCHIVED';

export const CONTRACT_CHANGED_CODE = 'CONTRACT_CHANGED';

export const CONTRACT_CONFLICT_CODE = 'CONTRACT_CONFLICT';

export const CONTRACT_HAS_EVENTS_CODE = 'CONTRACT_HAS_EVENTS';

export const CONTRACT_HAS_PAYMENTS_CODE = 'CONTRACT_HAS_PAYMENTS';

export const CONTRACT_RETAINED_CODE = 'CONTRACT_RETAINED';

export const CONTRACT_SIGNED_CODE = 'CONTRACT_SIGNED';

export const CONTRACT_STARTED_CODE = 'CONTRACT_STARTED';

export const CONTRACT_STATE_CODE = 'CONTRACT_STATE';

export const NO_PENDING_RENEWAL_CODE = 'NO_PENDING_RENEWAL';

export function isOptionalText(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

export function isOptionalNumber(value: unknown): value is number | null {
  return value === null || typeof value === 'number';
}

export function oneOf<Value extends string>(
  values: readonly Value[],
  value: unknown,
): Value | undefined {
  return values.find((candidate) => candidate === value);
}

export function partyOf(value: unknown): ContractParty | null {
  if (!isObject(value)) return null;

  const { id, name } = value;

  return typeof id === 'string' && isOptionalText(name) ? { id, name } : null;
}

export function periodOf(value: unknown): DatePeriod | null {
  if (!isObject(value)) return null;

  const { endDate, startDate } = value;

  return typeof endDate === 'string' && typeof startDate === 'string'
    ? { endDate, startDate }
    : null;
}

function confirmedPeriodOf(value: unknown): ContractPeriod | null {
  const period = periodOf(value);

  if (!period || !isObject(value)) return null;

  const { confirmedAt, sequence } = value;

  return typeof confirmedAt === 'string' && typeof sequence === 'number'
    ? { ...period, confirmedAt, sequence }
    : null;
}

function nonRenewalOf(value: unknown): NonRenewal | null {
  if (!isObject(value)) return null;

  const { intendedEndDate, noticeSentDate } = value;

  return typeof intendedEndDate === 'string' &&
    typeof noticeSentDate === 'string'
    ? { intendedEndDate, noticeSentDate }
    : null;
}

function renewalOf(value: unknown): ContractRenewal | null {
  if (!isObject(value)) return null;

  const state = oneOf(RENEWAL_STATES, value.state);

  const nonRenewal =
    value.nonRenewal === null ? null : nonRenewalOf(value.nonRenewal);

  const proposed = value.proposed === null ? null : periodOf(value.proposed);

  const isComplete =
    state !== undefined &&
    (nonRenewal !== null || value.nonRenewal === null) &&
    (proposed !== null || value.proposed === null);

  return isComplete ? { nonRenewal, proposed, state } : null;
}

export function allOf<Item>(
  value: unknown,
  parse: (entry: unknown) => Item | null,
): Item[] | null {
  if (!Array.isArray(value)) return null;

  const items: Item[] = [];

  for (const entry of value) {
    const item = parse(entry);

    if (!item) return null;

    items.push(item);
  }

  return items;
}

export function frequencyOf(value: unknown): RentFrequency | null | undefined {
  return value === null ? null : oneOf(RENT_FREQUENCIES, value);
}

function contractOf(value: unknown): Contract | null {
  if (!isObject(value)) return null;

  const {
    cancelledAt,
    children,
    createdAt,
    currentEndDate,
    depositAmount,
    earlyEndDate,
    effectiveEndDate,
    endDate,
    id,
    noticeDeadline,
    otherAdults,
    renewalMonths,
    rentAmount,
    signedAt,
    startDate,
    updatedAt,
  } = value;

  const periods = allOf(value.periods, confirmedPeriodOf);

  const pets = oneOf(PET_ANSWERS, value.pets);

  const property = partyOf(value.property);

  const renewal = renewalOf(value.renewal);

  const rentFrequency = frequencyOf(value.rentFrequency);

  const room = value.room === null ? null : partyOf(value.room);

  const signers = allOf(value.signers, partyOf);

  const status = oneOf(CONTRACT_STATUSES, value.status);

  if (
    !isOptionalText(cancelledAt) ||
    !isOptionalNumber(children) ||
    typeof createdAt !== 'string' ||
    typeof currentEndDate !== 'string' ||
    !isOptionalNumber(depositAmount) ||
    !isOptionalText(earlyEndDate) ||
    typeof effectiveEndDate !== 'string' ||
    typeof endDate !== 'string' ||
    typeof id !== 'string' ||
    !isOptionalText(noticeDeadline) ||
    !isOptionalNumber(otherAdults) ||
    !periods ||
    !pets ||
    !property ||
    !renewal ||
    !isOptionalNumber(renewalMonths) ||
    !isOptionalNumber(rentAmount) ||
    rentFrequency === undefined ||
    (room === null && value.room !== null) ||
    !isOptionalText(signedAt) ||
    !signers ||
    typeof startDate !== 'string' ||
    !status ||
    typeof updatedAt !== 'string'
  ) {
    return null;
  }

  return {
    cancelledAt,
    children,
    createdAt,
    currency: CONTRACT_CURRENCY,
    currentEndDate,
    depositAmount,
    earlyEndDate,
    effectiveEndDate,
    endDate,
    id,
    noticeDeadline,
    otherAdults,
    periods,
    pets,
    property,
    renewal,
    renewalMonths,
    rentAmount,
    rentFrequency,
    room,
    signedAt,
    signers,
    startDate,
    status,
    updatedAt,
  };
}

function parseContract(value: unknown): Contract | null {
  return contractOf(dataOf(value));
}

function parseContracts(value: unknown): Contract[] | null {
  return allOf(dataOf(value), contractOf);
}

function contractsPath(accountId: string): string {
  return `/accounts/${accountId}/contracts`;
}

function contractPath(accountId: string, contractId: string): string {
  return `${contractsPath(accountId)}/${contractId}`;
}

export function listContracts(
  accountId: string,
  propertyId: string | null = null,
): Promise<ApiResult<Contract[]>> {
  return apiRequest(
    GET_METHOD,
    `${contractsPath(accountId)}${propertyId === null ? '' : `?propertyId=${propertyId}`}`,
    parseContracts,
  );
}

export function getContract(
  accountId: string,
  contractId: string,
): Promise<ApiResult<Contract>> {
  return apiRequest(
    GET_METHOD,
    contractPath(accountId, contractId),
    parseContract,
  );
}

export function createContract(
  accountId: string,
  fields: ContractFields,
): Promise<ApiResult<Contract>> {
  return apiRequest(
    POST_METHOD,
    contractsPath(accountId),
    parseContract,
    fields,
  );
}

export function updateContract(
  accountId: string,
  contractId: string,
  changes: ContractRequest,
): Promise<ApiResult<Contract>> {
  return apiRequest(
    PATCH_METHOD,
    contractPath(accountId, contractId),
    parseContract,
    changes,
  );
}

export function deleteContract(
  accountId: string,
  contractId: string,
): Promise<ApiResult<true>> {
  return apiRequest(
    DELETE_METHOD,
    contractPath(accountId, contractId),
    parseNothing,
    {},
  );
}

function post(
  accountId: string,
  contractId: string,
  action: string,
  body: unknown = {},
): Promise<ApiResult<Contract>> {
  return apiRequest(
    POST_METHOD,
    `${contractPath(accountId, contractId)}/${action}`,
    parseContract,
    body,
  );
}

function remove(
  accountId: string,
  contractId: string,
  part: string,
): Promise<ApiResult<Contract>> {
  return apiRequest(
    DELETE_METHOD,
    `${contractPath(accountId, contractId)}/${part}`,
    parseContract,
    {},
  );
}

export function signContract(
  accountId: string,
  contractId: string,
): Promise<ApiResult<Contract>> {
  return post(accountId, contractId, 'sign');
}

export function returnContractToDraft(
  accountId: string,
  contractId: string,
): Promise<ApiResult<Contract>> {
  return post(accountId, contractId, 'return-to-draft');
}

export function cancelContract(
  accountId: string,
  contractId: string,
): Promise<ApiResult<Contract>> {
  return post(accountId, contractId, 'cancel');
}

export function confirmRenewal(
  accountId: string,
  contractId: string,
  terms: RenewalConfirmationRequest,
): Promise<ApiResult<Contract>> {
  return post(accountId, contractId, 'renewals', terms);
}

export function undoRenewal(
  accountId: string,
  contractId: string,
): Promise<ApiResult<Contract>> {
  return remove(accountId, contractId, 'renewals/latest');
}

export function setEarlyEnd(
  accountId: string,
  contractId: string,
  date: string,
): Promise<ApiResult<Contract>> {
  return apiRequest(
    PUT_METHOD,
    `${contractPath(accountId, contractId)}/early-end`,
    parseContract,
    { date },
  );
}

export function removeEarlyEnd(
  accountId: string,
  contractId: string,
): Promise<ApiResult<Contract>> {
  return remove(accountId, contractId, 'early-end');
}

export function recordNonRenewal(
  accountId: string,
  contractId: string,
  nonRenewal: NonRenewal,
): Promise<ApiResult<Contract>> {
  return apiRequest(
    PUT_METHOD,
    `${contractPath(accountId, contractId)}/non-renewal`,
    parseContract,
    nonRenewal,
  );
}

export function removeNonRenewal(
  accountId: string,
  contractId: string,
): Promise<ApiResult<Contract>> {
  return remove(accountId, contractId, 'non-renewal');
}
