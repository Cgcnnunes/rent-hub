'use client';

import type {
  Contract,
  ContractStatus,
  DatePeriod,
  PetAnswer,
  RentFrequency,
} from '@rent-hub/contracts';
import { LOCALE, MESSAGES, formatDate } from '@rent-hub/localization';
import Link from 'next/link';
import { useId } from 'react';
import type { ReactNode } from 'react';

import { useSession } from '../../_components/session';
import type { ApiFailure } from '../../_lib/api';
import {
  CONTRACT_ARCHIVED_CODE,
  CONTRACT_CHANGED_CODE,
  CONTRACT_CONFLICT_CODE,
  CONTRACT_HAS_EVENTS_CODE,
  CONTRACT_HAS_PAYMENTS_CODE,
  CONTRACT_RETAINED_CODE,
  CONTRACT_SIGNED_CODE,
  CONTRACT_STARTED_CODE,
  CONTRACT_STATE_CODE,
  NO_PENDING_RENEWAL_CODE,
} from '../../_lib/contracts-api';
import { failureMessage } from '../../_lib/messages';
import {
  FORBIDDEN_CODE,
  NOT_FOUND_CODE,
  VALIDATION_FAILED_CODE,
} from '../../_lib/portfolio-api';

export const CONTRACTS_PATH = '/contracts';

export const PAST_CONTRACTS_PATH = '/contracts/past';

export const NEW_CONTRACT_PATH = '/contracts/new';

const VIEW_CONTRACT_PATH = '/contracts/view';

const EDIT_CONTRACT_PATH = '/contracts/edit';

const RECORD_PARAMETER = 'id';

// Contract days are calendar days in Portugal, whatever time zone the person prefers for timestamps.
const BUSINESS_TIME_ZONE = 'Europe/Lisbon';

const DATE_TIME_ZONE = 'UTC';

const ISO_DATE_LOCALE = 'en-CA';

const MIDDAY_SUFFIX = 'T12:00:00Z';

const NAME_SEPARATOR = ' · ';

const LIST_SEPARATOR = ', ';

const CENTS_PER_EURO = 100;

const MONEY_DECIMALS = 2;

const DECIMAL_COMMA = ',';

const DECIMAL_POINT = '.';

const MONEY_PATTERN = /^[0-9]{1,7}([.,][0-9]{1,2})?$/;

export const DRAFT_STATUS = 'draft';

export const SIGNED_STATUS = 'signed';

export const CANCELLED_STATUS = 'cancelled';

export const ENDED_STATUS = 'ended';

export const ENDED_EARLY_STATUS = 'ended_early';

export const RENEWAL_UPCOMING = 'upcoming';

export const NON_RENEWAL_RECORDED = 'non_renewal_recorded';

export const STATUS_LABELS: Record<ContractStatus, string> = {
  cancelled: MESSAGES.contractStatusCancelled,
  draft: MESSAGES.contractStatusDraft,
  ended: MESSAGES.contractStatusEnded,
  ended_early: MESSAGES.contractStatusEndedEarly,
  signed: MESSAGES.contractStatusSigned,
};

export const FREQUENCY_LABELS: Record<RentFrequency, string> = {
  monthly: MESSAGES.contractFrequencyMonthly,
  quarterly: MESSAGES.contractFrequencyQuarterly,
  semiannual: MESSAGES.contractFrequencySemiannual,
  weekly: MESSAGES.contractFrequencyWeekly,
  yearly: MESSAGES.contractFrequencyYearly,
};

export const PET_LABELS: Record<PetAnswer, string> = {
  no: MESSAGES.contractPetsNo,
  unknown: MESSAGES.contractPetsUnknown,
  yes: MESSAGES.contractPetsYes,
};

const FAILURE_MESSAGES: Record<string, string> = {
  [CONTRACT_ARCHIVED_CODE]: MESSAGES.contractErrorArchived,
  [CONTRACT_CHANGED_CODE]: MESSAGES.contractErrorChanged,
  [CONTRACT_CONFLICT_CODE]: MESSAGES.contractErrorConflict,
  [CONTRACT_HAS_EVENTS_CODE]: MESSAGES.contractErrorEvents,
  [CONTRACT_HAS_PAYMENTS_CODE]: MESSAGES.contractErrorPayments,
  [CONTRACT_RETAINED_CODE]: MESSAGES.contractErrorRetained,
  [CONTRACT_SIGNED_CODE]: MESSAGES.contractErrorSigned,
  [CONTRACT_STARTED_CODE]: MESSAGES.contractErrorStarted,
  [CONTRACT_STATE_CODE]: MESSAGES.contractErrorState,
  [FORBIDDEN_CODE]: MESSAGES.portfolioErrorForbidden,
  [NO_PENDING_RENEWAL_CODE]: MESSAGES.contractErrorNoRenewal,
  [NOT_FOUND_CODE]: MESSAGES.portfolioErrorNotFound,
  [VALIDATION_FAILED_CODE]: MESSAGES.portfolioFieldsInvalid,
};

export function viewContractPath(contractId: string): string {
  return `${VIEW_CONTRACT_PATH}?${RECORD_PARAMETER}=${contractId}`;
}

export function editContractPath(contractId: string): string {
  return `${EDIT_CONTRACT_PATH}?${RECORD_PARAMETER}=${contractId}`;
}

// The current calendar day in Portugal, as YYYY-MM-DD.
export function today(): string {
  return new Intl.DateTimeFormat(ISO_DATE_LOCALE, {
    day: '2-digit',
    month: '2-digit',
    timeZone: BUSINESS_TIME_ZONE,
    year: 'numeric',
  }).format(new Date());
}

// Returns a formatter of calendar days (YYYY-MM-DD) in the date format the person chose.
export function useDay(): (date: string) => string {
  const { preferences } = useSession();

  return (date) =>
    formatDate(new Date(`${date}${MIDDAY_SUFFIX}`), {
      dateFormat: preferences.dateFormat,
      timeZone: DATE_TIME_ZONE,
    });
}

export function spaceName(contract: Contract): string {
  const property = contract.property.name ?? MESSAGES.contractHiddenName;

  return contract.room
    ? `${property}${NAME_SEPARATOR}${contract.room.name ?? MESSAGES.contractHiddenName}`
    : property;
}

export function signerNames(contract: Contract): string {
  return contract.signers
    .map((signer) => signer.name ?? MESSAGES.contractHiddenName)
    .join(LIST_SEPARATOR);
}

// The last day a signed contract keeps its space: the proposed renewal counts until it is decided.
export function reservedPeriod(contract: Contract): DatePeriod {
  const { proposed, state } = contract.renewal;

  return {
    endDate:
      state === RENEWAL_UPCOMING && proposed
        ? proposed.endDate
        : contract.effectiveEndDate,
    startDate: contract.startDate,
  };
}

export function isMoney(value: string): boolean {
  return MONEY_PATTERN.test(value) && toCents(value) > 0;
}

export function toCents(value: string): number {
  return Math.round(
    Number(value.replace(DECIMAL_COMMA, DECIMAL_POINT)) * CENTS_PER_EURO,
  );
}

export function fromCents(amount: number | null): string {
  return amount === null
    ? ''
    : (amount / CENTS_PER_EURO)
        .toFixed(MONEY_DECIMALS)
        .replace(DECIMAL_POINT, DECIMAL_COMMA);
}

export function byName(
  first: { name: string },
  second: { name: string },
): number {
  return first.name.localeCompare(second.name, LOCALE);
}

export function contractFailure(
  failure: ApiFailure,
  day: (date: string) => string,
): string {
  const message = FAILURE_MESSAGES[failure.code] ?? failureMessage(failure);

  if (failure.conflicts.length === 0) return message;

  const periods = failure.conflicts
    .map(
      (period) =>
        `${day(period.startDate)} ${MESSAGES.contractDateTo} ${day(period.endDate)}`,
    )
    .join(LIST_SEPARATOR);

  return `${message} ${MESSAGES.contractErrorConflictPeriods} ${periods}.`;
}

export function ContractLoadFailure({
  failure,
  onRetry,
}: {
  failure: ApiFailure;
  onRetry: () => void;
}): ReactNode {
  const day = useDay();

  return (
    <>
      <p className="notice notice--danger" role="alert">
        {contractFailure(failure, day)}
      </p>
      <div className="form__actions">
        <button className="button" onClick={onRetry} type="button">
          {MESSAGES.retry}
        </button>
      </div>
    </>
  );
}

export function BackToContracts(): ReactNode {
  return (
    <p>
      <Link className="link" href={CONTRACTS_PATH}>
        {MESSAGES.contractBackToList}
      </Link>
    </p>
  );
}

export function DateField({
  error,
  help,
  label,
  onChange,
  value,
}: {
  error?: string | null;
  help?: string;
  label: string;
  onChange: (value: string) => void;
  value: string;
}): ReactNode {
  const id = useId();

  const helpId = useId();

  const errorId = useId();

  const describedBy =
    [help ? helpId : null, error ? errorId : null]
      .filter((entry) => entry !== null)
      .join(' ') || undefined;

  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <input
        aria-describedby={describedBy}
        aria-invalid={error ? true : undefined}
        className="input"
        id={id}
        onChange={(event) => onChange(event.target.value)}
        type="date"
        value={value}
      />
      {help ? (
        <p className="field__help" id={helpId}>
          {help}
        </p>
      ) : null}
      {error ? (
        <p className="field__error" id={errorId}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
