import {
  CONTRACT_STATUSES,
  ContractStatusEnum,
  PET_ANSWERS,
  RENT_FREQUENCIES,
} from '@rent-hub/contracts';
import type {
  ContractStatus,
  DatePeriod,
  PetAnswer,
  RenewalState,
  RentFrequency,
} from '@rent-hub/contracts';

const DATE_PATTERN = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/;

const DATE_LENGTH = 10;

const YEAR_GROUP = 1;

const MONTH_GROUP = 2;

const DAY_GROUP = 3;

const DAY_BEFORE = -1;

const NEXT_DAY = 1;

const LAST_DAY_OF_PREVIOUS_MONTH = 0;

// Business days, such as "today" for a contract, follow the calendar of mainland Portugal.
const BUSINESS_TIME_ZONE = 'Europe/Lisbon';

// A locale whose date format is YYYY-MM-DD.
const ISO_DATE_LOCALE = 'en-CA';

export type StoredStatus =
  | typeof ContractStatusEnum.CANCELLED
  | typeof ContractStatusEnum.DRAFT
  | typeof ContractStatusEnum.SIGNED;

// The facts that decide which days a contract holds its space.
export interface ContractTerms {
  currentEndDate: string;
  earlyEndDate: string | null;
  nonRenewalNoticeDate: string | null;
  renewalMonths: number | null;
  startDate: string;
  status: StoredStatus;
}

function toUtc(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

function toDate(value: Date): string {
  return value.toISOString().slice(0, DATE_LENGTH);
}

export function isDate(value: string): boolean {
  const match = DATE_PATTERN.exec(value);

  if (!match) return false;

  const parsed = toUtc(value);

  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.getUTCFullYear() === Number(match[YEAR_GROUP]) &&
    parsed.getUTCMonth() + 1 === Number(match[MONTH_GROUP]) &&
    parsed.getUTCDate() === Number(match[DAY_GROUP])
  );
}

export function addDays(date: string, days: number): string {
  const value = toUtc(date);

  value.setUTCDate(value.getUTCDate() + days);

  return toDate(value);
}

// Adds calendar months; a day that the target month lacks becomes its last day.
export function addMonths(date: string, months: number): string {
  const value = toUtc(date);

  const day = value.getUTCDate();

  value.setUTCDate(1);

  value.setUTCMonth(value.getUTCMonth() + months);

  const lastDay = new Date(
    Date.UTC(
      value.getUTCFullYear(),
      value.getUTCMonth() + 1,
      LAST_DAY_OF_PREVIOUS_MONTH,
    ),
  ).getUTCDate();

  value.setUTCDate(Math.min(day, lastDay));

  return toDate(value);
}

export function businessDate(now: Date): string {
  return new Intl.DateTimeFormat(ISO_DATE_LOCALE, {
    day: '2-digit',
    month: '2-digit',
    timeZone: BUSINESS_TIME_ZONE,
    year: 'numeric',
  }).format(now);
}

export function isPetAnswer(value: unknown): value is PetAnswer {
  return PET_ANSWERS.some((answer) => answer === value);
}

export function isRentFrequency(value: unknown): value is RentFrequency {
  return RENT_FREQUENCIES.some((frequency) => frequency === value);
}

export function isContractStatus(value: unknown): value is ContractStatus {
  return CONTRACT_STATUSES.some((status) => status === value);
}

export function isStoredStatus(value: unknown): value is StoredStatus {
  return (
    value === ContractStatusEnum.DRAFT ||
    value === ContractStatusEnum.SIGNED ||
    value === ContractStatusEnum.CANCELLED
  );
}

// A renewal is unresolved until the landlord confirms it, records non-renewal, or the contract ends early.
export function isRenewalPending(terms: ContractTerms): boolean {
  return (
    terms.status === ContractStatusEnum.SIGNED &&
    terms.renewalMonths !== null &&
    terms.earlyEndDate === null &&
    terms.nonRenewalNoticeDate === null
  );
}

// The next period, were the contract renewed: it starts the day after the scheduled end.
export function proposedPeriod(
  currentEndDate: string,
  renewalMonths: number,
): DatePeriod {
  const startDate = addDays(currentEndDate, NEXT_DAY);

  return {
    endDate: addDays(addMonths(startDate, renewalMonths), DAY_BEFORE),
    startDate,
  };
}

export function effectiveEnd(terms: ContractTerms): string {
  return terms.earlyEndDate ?? terms.currentEndDate;
}

/**
 * The last day this contract keeps other contracts away from its space once
 * signed: the early end, otherwise the scheduled end extended by the
 * unresolved renewal.
 */
export function reservedEnd(terms: ContractTerms): string {
  const signed: ContractTerms = { ...terms, status: ContractStatusEnum.SIGNED };

  if (!isRenewalPending(signed) || signed.renewalMonths === null) {
    return effectiveEnd(signed);
  }

  return proposedPeriod(signed.currentEndDate, signed.renewalMonths).endDate;
}

export function renewalState(terms: ContractTerms): RenewalState {
  if (
    terms.status === ContractStatusEnum.SIGNED &&
    terms.nonRenewalNoticeDate !== null
  ) {
    return 'non_renewal_recorded';
  }

  return isRenewalPending(terms) ? 'upcoming' : 'none';
}

// "Ended" and "ended early" are not stored: they follow from the dates and the current day.
export function contractStatus(
  terms: ContractTerms,
  today: string,
): ContractStatus {
  if (terms.status !== ContractStatusEnum.SIGNED) return terms.status;

  if (terms.earlyEndDate !== null && today > terms.earlyEndDate) {
    return 'ended_early';
  }

  return today > terms.currentEndDate ? 'ended' : ContractStatusEnum.SIGNED;
}

export function hasStarted(terms: ContractTerms, today: string): boolean {
  return today >= terms.startDate;
}
