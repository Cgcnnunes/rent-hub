'use client';

import { RetryNotice } from '../../_components';
import {
  AccessLevelEnum,
  EXPENSE_AMOUNT_MAXIMUM,
  EXPENSE_DESCRIPTION_MAXIMUM_LENGTH,
  ErrorCodeEnum,
  RequestFieldEnum,
} from '@rent-hub/contracts';
import type {
  AccountSummary,
  AreaAccess,
  Expense,
  ExpenseCategory,
  ExpenseTotals,
  Property,
} from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { useState } from 'react';
import type { ReactNode } from 'react';

import type { ApiFailure, ApiResult } from '../../_lib';
import { areaFailureMessage } from '../../_lib';
import {
  EVERYTHING,
  PageParameterEnum,
  PagePathEnum,
  SeparatorEnum,
  isSingular,
  listProperties,
} from '../../_lib';
import { DateField, byName, isMoney, toCents } from '../contracts';
import { SelectField, money } from '../payments';
import { LoadPending, TextField, useLoad, usePropertyId } from '../properties';
import type { FailureView } from '../properties';

export const CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  condominium: MESSAGES.expenseCategoryCondominium,
  insurance: MESSAGES.expenseCategoryInsurance,
  maintenance: MESSAGES.expenseCategoryMaintenance,
  other: MESSAGES.expenseCategoryOther,
  taxes: MESSAGES.expenseCategoryTaxes,
  utilities: MESSAGES.expenseCategoryUtilities,
};

const FAILURE_MESSAGES: Record<string, string> = {
  [ErrorCodeEnum.ARCHIVED]: MESSAGES.expenseErrorArchived,
  [ErrorCodeEnum.DOCUMENTS_ATTACHED]: MESSAGES.expenseErrorDocuments,
  [ErrorCodeEnum.FORBIDDEN]: MESSAGES.portfolioErrorForbidden,
  [ErrorCodeEnum.IDEMPOTENCY_KEY_REUSED]: MESSAGES.expenseErrorRepeated,
  [ErrorCodeEnum.NOT_FOUND]: MESSAGES.expenseErrorMissing,
};

const FIELD_MESSAGES: Record<string, string> = {
  [RequestFieldEnum.AMOUNT]: MESSAGES.rentAmountInvalid,
  [RequestFieldEnum.EXPENSE_DATE]: MESSAGES.rentDateRequired,
};

export function expenseFailure(failure: ApiFailure): string {
  return areaFailureMessage(failure, FAILURE_MESSAGES, FIELD_MESSAGES);
}

export function editExpensePath(expenseId: string): string {
  return `${PagePathEnum.EDIT_EXPENSE}?${PageParameterEnum.ID}=${expenseId}`;
}

// Opens the steps with the property already chosen.
export function newExpensePath(propertyId: string): string {
  return `${PagePathEnum.NEW_EXPENSE}?${PageParameterEnum.PROPERTY}=${propertyId}`;
}

// Names an expense by what it was and how much: "Seguros · 310,00 €".
export function expenseTitle(expense: Expense): string {
  return `${CATEGORY_LABELS[expense.category]}${SeparatorEnum.LABEL}${money(expense.amount)}`;
}

// Says in one sentence how many expenses there are and what they add up to.
export function totalsSentence(totals: ExpenseTotals): string {
  const noun = isSingular(totals.count)
    ? MESSAGES.expenseCountOne
    : MESSAGES.expenseCountMany;

  return `${MESSAGES.expenseTotalStart} ${totals.count} ${noun}, ${MESSAGES.expenseTotalAmount} ${money(totals.amount)}.`;
}

/**
 * Loads every property of the account, archived ones included, so that an
 * expense can be shown with the name of its property. A member without access
 * to properties gets none, and the pages then show a reserved name.
 */
export async function loadProperties(
  accountId: string,
  access: AreaAccess,
): Promise<ApiResult<Property[]>> {
  if (access.properties === AccessLevelEnum.NO_ACCESS)
    return { data: [], ok: true };

  const [active, archived] = await Promise.all([
    listProperties(accountId, false),
    listProperties(accountId, true),
  ]);

  if (!active.ok) return active;

  if (!archived.ok) return archived;

  return { data: [...active.data, ...archived.data].sort(byName), ok: true };
}

// The properties a list can be filtered by, and the chosen one.
export interface PropertyChoice {
  choose: (choice: string) => void;
  properties: Property[];
  propertyId: string | null;
}

export function usePropertyChoice(account: AccountSummary): PropertyChoice {
  const [choice, choose] = useState(EVERYTHING);

  const { state } = useLoad(account.id, () =>
    loadProperties(account.id, account.access),
  );

  const properties = state.status === 'ready' ? state.data : [];

  // A property chosen in another account is not a choice in this one.
  const propertyId =
    properties.find((property) => property.id === choice)?.id ?? null;

  return { choose, properties, propertyId };
}

// The property filter; hidden when there is no property to choose.
export function PropertyFilter({
  choice,
}: {
  choice: PropertyChoice;
}): ReactNode {
  if (choice.properties.length === 0) return null;

  return (
    <SelectField
      label={MESSAGES.expensePropertyLabel}
      onChange={choice.choose}
      value={choice.propertyId ?? EVERYTHING}
    >
      <option value={EVERYTHING}>{MESSAGES.expenseAllProperties}</option>
      {choice.properties.map((property) => (
        <option key={property.id} value={property.id}>
          {property.name}
        </option>
      ))}
    </SelectField>
  );
}

// A section of a property page that lists the records of one area.
export interface PropertySectionProps {
  canAdd: boolean;
  propertyId: string;
}

// What the steps for a new record receive once the active properties have loaded.
export interface NewRecordProps {
  accountId: string;
  firstPropertyId: string;
  properties: readonly Property[];
}

// Loads the properties a new record can belong to and starts the steps on the one the address names.
export function NewRecordLoader({
  accountId,
  failure,
  noProperties,
  steps: Steps,
}: {
  accountId: string;
  failure: FailureView;
  noProperties: string;
  steps: (props: NewRecordProps) => ReactNode;
}): ReactNode {
  const asked = usePropertyId();

  // An archived property accepts no new record, so only the active ones are offered.
  const { retry, state } = useLoad(accountId, () =>
    listProperties(accountId, false),
  );

  if (state.status !== 'ready') {
    return <LoadPending failure={failure} onRetry={retry} state={state} />;
  }

  const [first] = state.data;

  if (!first) {
    return (
      <>
        <p className="notice">{noProperties}</p>
        <div className="form__actions">
          <Link className="button" href={PagePathEnum.NEW_PROPERTY}>
            {MESSAGES.portfolioAddProperty}
          </Link>
        </div>
      </>
    );
  }

  // A property named in the address is used only when it is one the person can choose.
  const preset = state.data.find((property) => property.id === asked);

  return (
    <Steps
      accountId={accountId}
      firstPropertyId={(preset ?? first).id}
      properties={state.data}
    />
  );
}

// The choice of property in the first step of a new record.
export function PropertySelect({
  onChange,
  properties,
  value,
}: {
  onChange: (value: string) => void;
  properties: readonly Property[];
  value: string;
}): ReactNode {
  return (
    <SelectField
      label={MESSAGES.expensePropertyLabel}
      onChange={onChange}
      value={value}
    >
      {properties.map((property) => (
        <option key={property.id} value={property.id}>
          {property.name}
        </option>
      ))}
    </SelectField>
  );
}

export function propertyName(
  properties: readonly Property[],
  propertyId: string,
): string {
  return (
    properties.find((property) => property.id === propertyId)?.name ??
    MESSAGES.contractHiddenName
  );
}

export interface DetailProblems {
  amount?: string;
  date?: string;
}

// What is wrong with the amount and the date as typed; empty when both can be sent.
export function detailProblems(amount: string, date: string): DetailProblems {
  const problems: DetailProblems = {};

  if (!isMoney(amount)) {
    problems.amount = MESSAGES.rentAmountInvalid;
  } else if (toCents(amount) > EXPENSE_AMOUNT_MAXIMUM) {
    problems.amount = `${MESSAGES.expenseAmountTooLarge} ${money(EXPENSE_AMOUNT_MAXIMUM)}.`;
  }

  if (date === '') problems.date = MESSAGES.rentDateRequired;

  return problems;
}

export function hasProblems(problems: DetailProblems): boolean {
  return Object.keys(problems).length > 0;
}

// The amount, the date, and the description of an expense, asked the same way when recording and when correcting.
export function DetailFields({
  amount,
  date,
  description,
  onAmount,
  onDate,
  onDescription,
  problems,
}: {
  amount: string;
  date: string;
  description: string;
  onAmount: (value: string) => void;
  onDate: (value: string) => void;
  onDescription: (value: string) => void;
  problems: DetailProblems;
}): ReactNode {
  return (
    <>
      <TextField
        error={problems.amount}
        help={MESSAGES.contractAmountHelp}
        inputMode="decimal"
        label={MESSAGES.expenseAmountLabel}
        onChange={onAmount}
        value={amount}
      />
      <DateField
        error={problems.date}
        help={MESSAGES.expenseDateHelp}
        label={MESSAGES.expenseDateLabel}
        onChange={onDate}
        value={date}
      />
      <TextField
        help={MESSAGES.expenseDescriptionHelp}
        label={MESSAGES.expenseDescriptionLabel}
        maxLength={EXPENSE_DESCRIPTION_MAXIMUM_LENGTH}
        multiline
        onChange={onDescription}
        value={description}
      />
    </>
  );
}

/**
 * A list of expenses, each named by its type and amount, with a sentence that
 * says when it was and what for. The property is named only when the list
 * mixes properties.
 */
export function ExpenseRows({
  canChange,
  day,
  expenses,
  properties,
}: {
  canChange: boolean;
  day: (date: string) => string;
  expenses: readonly Expense[];
  properties: readonly Property[] | null;
}): ReactNode {
  return (
    <ul className="records">
      {expenses.map((expense) => (
        <li className="records__item" key={expense.id}>
          <div className="records__row records__row--wrap">
            <div>
              <p className="records__title">{expenseTitle(expense)}</p>
              <p className="records__text">
                {properties
                  ? `${propertyName(properties, expense.propertyId)}. `
                  : null}
                {day(expense.expenseDate)}.
                {expense.description ? ` ${expense.description}` : null}
              </p>
            </div>
            {canChange ? (
              <div className="records__actions">
                <Link
                  aria-label={`${MESSAGES.expenseChange} ${expenseTitle(expense)}, ${day(expense.expenseDate)}`}
                  className="button"
                  href={editExpensePath(expense.id)}
                >
                  {MESSAGES.expenseChange}
                </Link>
              </div>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function BackToExpenses(): ReactNode {
  return (
    <p>
      <Link className="link" href={PagePathEnum.EXPENSES}>
        {MESSAGES.expenseBackToList}
      </Link>
    </p>
  );
}

export function ExpenseLoadFailure({
  failure,
  onRetry,
}: {
  failure: ApiFailure;
  onRetry: () => void;
}): ReactNode {
  return <RetryNotice message={expenseFailure(failure)} onRetry={onRetry} />;
}
