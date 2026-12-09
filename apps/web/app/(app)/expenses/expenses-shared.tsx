'use client';

import {
  EXPENSE_AMOUNT_MAXIMUM,
  EXPENSE_DESCRIPTION_MAXIMUM_LENGTH,
} from '@rent-hub/contracts';
import type {
  AreaAccess,
  Expense,
  ExpenseCategory,
  ExpenseTotals,
  Property,
} from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import type { ReactNode } from 'react';

import type { ApiFailure, ApiResult } from '../../_lib/api';
import { AMOUNT_FIELD, EXPENSE_DATE_FIELD } from '../../_lib/expenses-api';
import { failureMessage } from '../../_lib/messages';
import {
  ARCHIVED_CODE,
  DOCUMENTS_ATTACHED_CODE,
  FORBIDDEN_CODE,
  NOT_FOUND_CODE,
  VALIDATION_FAILED_CODE,
  listProperties,
} from '../../_lib/portfolio-api';
import { IDEMPOTENCY_KEY_REUSED_CODE } from '../../_lib/rent-api';
import {
  DateField,
  byName,
  isMoney,
  toCents,
} from '../contracts/contracts-shared';
import { money } from '../payments/rent-shared';
import { NO_ACCESS_LEVEL, TextField } from '../properties/portfolio-shared';

export const EXPENSES_PATH = '/expenses';

export const NEW_EXPENSE_PATH = '/expenses/new';

const EDIT_EXPENSE_PATH = '/expenses/edit';

const RECORD_PARAMETER = 'id';

const PROPERTY_PARAMETER = 'property';

const TITLE_SEPARATOR = ' · ';

const SINGLE = 1;

export const CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  condominium: MESSAGES.expenseCategoryCondominium,
  insurance: MESSAGES.expenseCategoryInsurance,
  maintenance: MESSAGES.expenseCategoryMaintenance,
  other: MESSAGES.expenseCategoryOther,
  taxes: MESSAGES.expenseCategoryTaxes,
  utilities: MESSAGES.expenseCategoryUtilities,
};

const FAILURE_MESSAGES: Record<string, string> = {
  [ARCHIVED_CODE]: MESSAGES.expenseErrorArchived,
  [DOCUMENTS_ATTACHED_CODE]: MESSAGES.expenseErrorDocuments,
  [FORBIDDEN_CODE]: MESSAGES.portfolioErrorForbidden,
  [IDEMPOTENCY_KEY_REUSED_CODE]: MESSAGES.expenseErrorRepeated,
  [NOT_FOUND_CODE]: MESSAGES.expenseErrorMissing,
};

const FIELD_MESSAGES: Record<string, string> = {
  [AMOUNT_FIELD]: MESSAGES.rentAmountInvalid,
  [EXPENSE_DATE_FIELD]: MESSAGES.rentDateRequired,
};

export function expenseFailure(failure: ApiFailure): string {
  if (failure.code === VALIDATION_FAILED_CODE) {
    const field = failure.fields.find((name) => name in FIELD_MESSAGES);

    return field ? FIELD_MESSAGES[field] : MESSAGES.portfolioFieldsInvalid;
  }

  return FAILURE_MESSAGES[failure.code] ?? failureMessage(failure);
}

export function editExpensePath(expenseId: string): string {
  return `${EDIT_EXPENSE_PATH}?${RECORD_PARAMETER}=${expenseId}`;
}

// Opens the steps with the property already chosen.
export function newExpensePath(propertyId: string): string {
  return `${NEW_EXPENSE_PATH}?${PROPERTY_PARAMETER}=${propertyId}`;
}

// Names an expense by what it was and how much: "Seguros · 310,00 €".
export function expenseTitle(expense: Expense): string {
  return `${CATEGORY_LABELS[expense.category]}${TITLE_SEPARATOR}${money(expense.amount)}`;
}

// Says in one sentence how many expenses there are and what they add up to.
export function totalsSentence(totals: ExpenseTotals): string {
  const noun =
    totals.count === SINGLE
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
  if (access.properties === NO_ACCESS_LEVEL) return { data: [], ok: true };

  const [active, archived] = await Promise.all([
    listProperties(accountId, false),
    listProperties(accountId, true),
  ]);

  if (!active.ok) return active;

  if (!archived.ok) return archived;

  return { data: [...active.data, ...archived.data].sort(byName), ok: true };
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
      <Link className="link" href={EXPENSES_PATH}>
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
  return (
    <>
      <p className="notice notice--danger" role="alert">
        {expenseFailure(failure)}
      </p>
      <div className="form__actions">
        <button className="button" onClick={onRetry} type="button">
          {MESSAGES.retry}
        </button>
      </div>
    </>
  );
}
