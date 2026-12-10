import {
  CONTRACT_STATUSES,
  CURRENCY,
  HttpMethodEnum,
  PET_ANSWERS,
  QueryParameterEnum,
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
  NoticeReminder,
  RenewalConfirmationRequest,
  RentFrequency,
} from '@rent-hub/contracts';

import {
  apiRequest,
  dataOf,
  isObject,
  isOptionalNumber,
  isOptionalText,
  parseNothing,
} from './api';
import type { ApiResult } from './api';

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

function reminderOf(value: unknown): NoticeReminder | null {
  if (!isObject(value)) return null;

  const { date, daysBefore, passed } = value;

  return typeof date === 'string' &&
    typeof daysBefore === 'number' &&
    typeof passed === 'boolean'
    ? { date, daysBefore, passed }
    : null;
}

function dayCountOf(value: unknown): number | null {
  return typeof value === 'number' ? value : null;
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

type ContractParties = Pick<
  Contract,
  'property' | 'rentFrequency' | 'room' | 'signers' | 'status'
>;

// The space, the signers and the state that every answer about a contract carries; null when any is unreadable.
export function contractPartiesOf(
  value: Record<string, unknown>,
): ContractParties | null {
  const property = partyOf(value.property);

  const rentFrequency = frequencyOf(value.rentFrequency);

  const room = value.room === null ? null : partyOf(value.room);

  const signers = allOf(value.signers, partyOf);

  const status = oneOf(CONTRACT_STATUSES, value.status);

  if (
    !property ||
    rentFrequency === undefined ||
    (room === null && value.room !== null) ||
    !signers ||
    !status
  ) {
    return null;
  }

  return { property, rentFrequency, room, signers, status };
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

  const noticeReminderDays = allOf(value.noticeReminderDays, dayCountOf);

  const noticeReminders = allOf(value.noticeReminders, reminderOf);

  const pets = oneOf(PET_ANSWERS, value.pets);

  const renewal = renewalOf(value.renewal);

  const parties = contractPartiesOf(value);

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
    !noticeReminderDays ||
    !noticeReminders ||
    !isOptionalNumber(otherAdults) ||
    !periods ||
    !parties ||
    !pets ||
    !renewal ||
    !isOptionalNumber(renewalMonths) ||
    !isOptionalNumber(rentAmount) ||
    !isOptionalText(signedAt) ||
    typeof startDate !== 'string' ||
    typeof updatedAt !== 'string'
  ) {
    return null;
  }

  return {
    cancelledAt,
    children,
    createdAt,
    currency: CURRENCY,
    currentEndDate,
    depositAmount,
    earlyEndDate,
    effectiveEndDate,
    endDate,
    id,
    noticeDeadline,
    noticeReminderDays,
    noticeReminders,
    otherAdults,
    periods,
    ...parties,
    pets,
    renewal,
    renewalMonths,
    rentAmount,
    signedAt,
    startDate,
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
  const query =
    propertyId === null
      ? ''
      : `?${new URLSearchParams({ [QueryParameterEnum.PROPERTY_ID]: propertyId })}`;

  return apiRequest(
    HttpMethodEnum.GET,
    `${contractsPath(accountId)}${query}`,
    parseContracts,
  );
}

export function getContract(
  accountId: string,
  contractId: string,
): Promise<ApiResult<Contract>> {
  return apiRequest(
    HttpMethodEnum.GET,
    contractPath(accountId, contractId),
    parseContract,
  );
}

export function createContract(
  accountId: string,
  fields: ContractFields,
): Promise<ApiResult<Contract>> {
  return apiRequest(
    HttpMethodEnum.POST,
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
    HttpMethodEnum.PATCH,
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
    HttpMethodEnum.DELETE,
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
    HttpMethodEnum.POST,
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
    HttpMethodEnum.DELETE,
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
    HttpMethodEnum.PUT,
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
    HttpMethodEnum.PUT,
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
