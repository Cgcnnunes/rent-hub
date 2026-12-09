'use client';

import type {
  DepositMovementKind,
  ExpectedRent,
  PaymentMethod,
  RentContract,
  RentLedger,
} from '@rent-hub/contracts';
import { LOCALE, MESSAGES, formatMoney } from '@rent-hub/localization';
import Link from 'next/link';
import { useEffect, useId, useRef } from 'react';
import type { FormEvent, ReactNode } from 'react';

import { FormError } from '../../_components/fields';
import type { ApiFailure, ApiResult } from '../../_lib/api';
import { failureMessage } from '../../_lib/messages';
import {
  FORBIDDEN_CODE,
  NOT_FOUND_CODE,
  VALIDATION_FAILED_CODE,
} from '../../_lib/portfolio-api';
import {
  ALLOCATIONS_EXCEED_RECEIPT_CODE,
  ALLOCATION_TOO_LARGE_CODE,
  AMOUNT_BELOW_SETTLED_CODE,
  CONTRACT_NOT_SIGNED_CODE,
  DEPOSIT_BALANCE_NEGATIVE_CODE,
  IDEMPOTENCY_KEY_REUSED_CODE,
  RECEIPT_ALLOCATED_CODE,
  REDUCTION_TOO_LARGE_CODE,
  RENT_CHANGED_CODE,
  RENT_CHANGE_DATE_TAKEN_CODE,
  RENT_CHANGE_NOT_PROPOSED_CODE,
  RENT_CHANGE_PREVIEW_OUTDATED_CODE,
  RENT_HAS_ACTIVITY_CODE,
  RENT_PERIOD_DELETED_CODE,
  RENT_PERIOD_SUPPRESSED_CODE,
  RENT_PERIOD_TAKEN_CODE,
  RENT_SCHEDULE_TOO_LONG_CODE,
  newRequestKey,
} from '../../_lib/rent-api';

export const PAYMENTS_PATH = '/payments';

const VIEW_RENT_PATH = '/payments/view';

const RECORD_PARAMETER = 'id';

const NAME_SEPARATOR = ' · ';

const LIST_SEPARATOR = ', ';

const MONTH_TIME_ZONE = 'UTC';

const MIDDAY_SUFFIX = 'T12:00:00Z';

const FIRST_DAY = 1;

const DAY_MILLISECONDS = 86_400_000;

export const SETTLED_STATUS = 'settled';

export const OVERDUE_STATUS = 'overdue';

export const PARTIAL_STATUS = 'partial';

export const PROPOSED_STATUS = 'proposed';

export const APPLIED_STATUS = 'applied';

export const DEDUCTED_KIND = 'deducted';

export const RECEIVED_KIND = 'received';

export const WEEKLY_FREQUENCY = 'weekly';

export const MONTHLY_FREQUENCY = 'monthly';

export type Day = (date: string) => string;

// Called with the records as they are after a change, and the sentence that says what was done.
export type Done = (ledger: RentLedger, message: string) => void;

export const METHOD_LABELS: Record<PaymentMethod, string> = {
  bank_transfer: MESSAGES.rentMethodBankTransfer,
  cash: MESSAGES.rentMethodCash,
  cheque: MESSAGES.rentMethodCheque,
  direct_debit: MESSAGES.rentMethodDirectDebit,
  mb_way: MESSAGES.rentMethodMbWay,
  other: MESSAGES.rentMethodOther,
};

export const DEPOSIT_KIND_LABELS: Record<DepositMovementKind, string> = {
  deducted: MESSAGES.rentDepositKindDeducted,
  received: MESSAGES.rentDepositKindReceived,
  returned: MESSAGES.rentDepositKindReturned,
};

const FAILURE_MESSAGES: Record<string, string> = {
  [ALLOCATION_TOO_LARGE_CODE]: MESSAGES.rentErrorAllocationTooLarge,
  [ALLOCATIONS_EXCEED_RECEIPT_CODE]: MESSAGES.rentErrorAllocationsExceed,
  [AMOUNT_BELOW_SETTLED_CODE]: MESSAGES.rentErrorAmountBelowSettled,
  [CONTRACT_NOT_SIGNED_CODE]: MESSAGES.rentErrorNotSigned,
  [DEPOSIT_BALANCE_NEGATIVE_CODE]: MESSAGES.rentErrorDepositNegative,
  [FORBIDDEN_CODE]: MESSAGES.portfolioErrorForbidden,
  [IDEMPOTENCY_KEY_REUSED_CODE]: MESSAGES.rentErrorChanged,
  [NOT_FOUND_CODE]: MESSAGES.portfolioErrorNotFound,
  [RECEIPT_ALLOCATED_CODE]: MESSAGES.rentErrorReceiptAllocated,
  [REDUCTION_TOO_LARGE_CODE]: MESSAGES.rentErrorReductionTooLarge,
  [RENT_CHANGE_DATE_TAKEN_CODE]: MESSAGES.rentErrorChangeDateTaken,
  [RENT_CHANGE_NOT_PROPOSED_CODE]: MESSAGES.rentErrorChangeNotProposed,
  [RENT_CHANGE_PREVIEW_OUTDATED_CODE]: MESSAGES.rentErrorPreviewOutdated,
  [RENT_CHANGED_CODE]: MESSAGES.rentErrorChanged,
  [RENT_HAS_ACTIVITY_CODE]: MESSAGES.rentErrorHasActivity,
  [RENT_PERIOD_DELETED_CODE]: MESSAGES.rentErrorPeriodDeleted,
  [RENT_PERIOD_SUPPRESSED_CODE]: MESSAGES.rentErrorPeriodSuppressed,
  [RENT_PERIOD_TAKEN_CODE]: MESSAGES.rentErrorPeriodTaken,
  [RENT_SCHEDULE_TOO_LONG_CODE]: MESSAGES.rentErrorScheduleTooLong,
  [VALIDATION_FAILED_CODE]: MESSAGES.portfolioFieldsInvalid,
};

export function rentFailure(failure: ApiFailure): string {
  return FAILURE_MESSAGES[failure.code] ?? failureMessage(failure);
}

export function viewRentPath(contractId: string): string {
  return `${VIEW_RENT_PATH}?${RECORD_PARAMETER}=${contractId}`;
}

export function money(amount: number): string {
  return formatMoney(amount, LOCALE);
}

export function rentSpaceName(contract: RentContract): string {
  const property = contract.property.name ?? MESSAGES.contractHiddenName;

  return contract.room
    ? `${property}${NAME_SEPARATOR}${contract.room.name ?? MESSAGES.contractHiddenName}`
    : property;
}

export function rentSignerNames(contract: RentContract): string {
  return contract.signers
    .map((signer) => signer.name ?? MESSAGES.contractHiddenName)
    .join(LIST_SEPARATOR);
}

function instantOf(date: string): Date {
  return new Date(`${date}${MIDDAY_SUFFIX}`);
}

function isWholeMonth(start: string, end: string): boolean {
  const first = instantOf(start);

  const dayAfter = new Date(instantOf(end).getTime() + DAY_MILLISECONDS);

  return (
    first.getUTCDate() === FIRST_DAY &&
    dayAfter.getUTCDate() === FIRST_DAY &&
    first.getUTCMonth() === instantOf(end).getUTCMonth() &&
    first.getUTCFullYear() === instantOf(end).getUTCFullYear()
  );
}

// The month of a calendar day, named with its year ("Março de 2026").
export function monthName(date: string): string {
  const name = new Intl.DateTimeFormat(LOCALE, {
    month: 'long',
    timeZone: MONTH_TIME_ZONE,
    year: 'numeric',
  }).format(instantOf(date));

  return `${name.charAt(0).toLocaleUpperCase(LOCALE)}${name.slice(1)}`;
}

// A whole calendar month is named ("Março de 2026"); any other period shows its two days.
export function periodLabel(start: string, end: string, day: Day): string {
  return isWholeMonth(start, end)
    ? monthName(start)
    : `${day(start)} ${MESSAGES.contractDateTo} ${day(end)}`;
}

export function rentLabel(rent: ExpectedRent, day: Day): string {
  return periodLabel(rent.periodStart, rent.periodEnd, day);
}

// Says in one sentence how much of a rent is still to pay and by when.
export function rentSentence(rent: ExpectedRent, day: Day): string {
  if (rent.status === SETTLED_STATUS) {
    return `${MESSAGES.rentEntryPaid} ${money(rent.amount)}.`;
  }

  const due =
    rent.status === OVERDUE_STATUS
      ? `${MESSAGES.rentEntryLateSince} ${day(rent.dueDate)}.`
      : `${MESSAGES.rentEntryDueOn} ${day(rent.dueDate)}.`;

  return rent.remainingAmount === rent.amount
    ? `${money(rent.amount)}. ${due}`
    : `${MESSAGES.rentEntryRemaining} ${money(rent.remainingAmount)} ${MESSAGES.rentOf} ${money(rent.amount)}. ${due}`;
}

/**
 * Gives one request key for each distinct content. Pressing the button twice,
 * or trying again after a lost answer, sends the same key; changing an answer
 * gives a new one.
 */
export function useRequestKey(): (content: unknown) => string {
  const last = useRef<{ content: string; key: string } | null>(null);

  return (content) => {
    const serialized = JSON.stringify(content);

    if (last.current?.content !== serialized) {
      last.current = { content: serialized, key: newRequestKey() };
    }

    return last.current.key;
  };
}

// Sends a change and reports the outcome; the caller shows the error next to its own form.
export async function settle(
  request: Promise<ApiResult<RentLedger>>,
  onDone: Done,
  message: string,
): Promise<ApiFailure | null> {
  const result = await request;

  if (!result.ok) return result;

  onDone(result.data, message);

  return null;
}

// A panel with one question. Its title takes the focus when it appears, so the keyboard and a screen reader land on it.
export function QuestionPanel({
  backLabel = MESSAGES.cancel,
  busy,
  children,
  error,
  onBack,
  onSubmit,
  step,
  submitLabel,
  title,
  total,
}: {
  backLabel?: string;
  busy: boolean;
  children: ReactNode;
  error: string | null;
  onBack: () => void;
  onSubmit: (() => void) | null;
  step?: number;
  submitLabel: string;
  title: string;
  total?: number;
}): ReactNode {
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    heading.current?.focus();
  }, [step]);

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();

    onSubmit?.();
  };

  return (
    <section className="panel">
      {step !== undefined && total !== undefined ? (
        <p className="steps">
          {MESSAGES.contractStep} {step} {MESSAGES.contractStepOf} {total}
        </p>
      ) : null}
      <h2 className="panel__title" ref={heading} tabIndex={-1}>
        {title}
      </h2>
      <form className="form" noValidate onSubmit={submit}>
        <FormError message={error} />
        {children}
        <div className="form__actions">
          {onSubmit ? (
            <button
              className="button button--primary"
              disabled={busy}
              type="submit"
            >
              {submitLabel}
            </button>
          ) : null}
          <button
            className="button"
            disabled={busy}
            onClick={onBack}
            type="button"
          >
            {backLabel}
          </button>
        </div>
      </form>
    </section>
  );
}

export function SelectField({
  children,
  help,
  label,
  onChange,
  value,
}: {
  children: ReactNode;
  help?: string;
  label: string;
  onChange: (value: string) => void;
  value: string;
}): ReactNode {
  const id = useId();

  const helpId = useId();

  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <select
        aria-describedby={help ? helpId : undefined}
        className="select"
        id={id}
        onChange={(event) => onChange(event.target.value)}
        value={value}
      >
        {children}
      </select>
      {help ? (
        <p className="field__help" id={helpId}>
          {help}
        </p>
      ) : null}
    </div>
  );
}

export function RadioChoice<Value extends string>({
  legend,
  onChange,
  options,
  value,
}: {
  legend: string;
  onChange: (value: Value) => void;
  options: readonly { label: string; value: Value }[];
  value: Value;
}): ReactNode {
  const group = useId();

  return (
    <fieldset className="choice">
      <legend className="field__label">{legend}</legend>
      {options.map((option) => (
        <label className="choice__option" key={option.value}>
          <input
            checked={value === option.value}
            name={group}
            onChange={() => onChange(option.value)}
            type="radio"
            value={option.value}
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}

export function BackToPayments(): ReactNode {
  return (
    <p>
      <Link className="link" href={PAYMENTS_PATH}>
        {MESSAGES.rentBackToList}
      </Link>
    </p>
  );
}

export function RentLoadFailure({
  failure,
  onRetry,
}: {
  failure: ApiFailure;
  onRetry: () => void;
}): ReactNode {
  return (
    <>
      <p className="notice notice--danger" role="alert">
        {rentFailure(failure)}
      </p>
      <div className="form__actions">
        <button className="button" onClick={onRetry} type="button">
          {MESSAGES.retry}
        </button>
      </div>
    </>
  );
}
