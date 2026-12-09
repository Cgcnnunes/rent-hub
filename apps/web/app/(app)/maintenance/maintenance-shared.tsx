'use client';

import {
  MAINTENANCE_DESCRIPTION_MAXIMUM_LENGTH,
  MAINTENANCE_ESTIMATE_MAXIMUM,
  MAINTENANCE_TITLE_MAXIMUM_LENGTH,
} from '@rent-hub/contracts';
import type {
  Maintenance,
  MaintenanceFields,
  MaintenanceStatus,
  Property,
} from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { MAINTENANCE_PATH } from '../../_components/navigation';
import type { ApiFailure } from '../../_lib/api';
import {
  COMPLETED_DATE_FIELD,
  ESTIMATED_AMOUNT_FIELD,
  EXPENSE_ALREADY_LINKED_CODE,
  EXPENSE_OTHER_PROPERTY_CODE,
  INVALID_STATUS_CHANGE_CODE,
  MAINTENANCE_CHANGED_CODE,
  PLANNED_DATE_FIELD,
  REPORTED_DATE_FIELD,
  TITLE_FIELD,
} from '../../_lib/maintenance-api';
import { failureMessage } from '../../_lib/messages';
import {
  ARCHIVED_CODE,
  DOCUMENTS_ATTACHED_CODE,
  FORBIDDEN_CODE,
  NOT_FOUND_CODE,
  VALIDATION_FAILED_CODE,
} from '../../_lib/portfolio-api';
import { DateField, isMoney, toCents } from '../contracts/contracts-shared';
import { propertyName } from '../expenses/expenses-shared';
import { money } from '../payments/rent-shared';
import { TextField } from '../properties/portfolio-shared';

export { MAINTENANCE_PATH };

export const NEW_MAINTENANCE_PATH = '/maintenance/new';

const VIEW_MAINTENANCE_PATH = '/maintenance/view';

const EDIT_MAINTENANCE_PATH = '/maintenance/edit';

const RECORD_PARAMETER = 'id';

const PROPERTY_PARAMETER = 'property';

export const OPEN_STATUS = 'open';

export const IN_PROGRESS_STATUS = 'in_progress';

export const COMPLETED_STATUS = 'completed';

export const CANCELLED_STATUS = 'cancelled';

// The statuses of work that still needs someone's attention.
const PENDING_STATUSES: readonly MaintenanceStatus[] = [
  OPEN_STATUS,
  IN_PROGRESS_STATUS,
];

export const STATUS_LABELS: Record<MaintenanceStatus, string> = {
  cancelled: MESSAGES.maintenanceStatusCancelled,
  completed: MESSAGES.maintenanceStatusCompleted,
  in_progress: MESSAGES.maintenanceStatusInProgress,
  open: MESSAGES.maintenanceStatusOpen,
};

const FAILURE_MESSAGES: Record<string, string> = {
  [ARCHIVED_CODE]: MESSAGES.maintenanceErrorArchived,
  [DOCUMENTS_ATTACHED_CODE]: MESSAGES.maintenanceErrorDocuments,
  [EXPENSE_ALREADY_LINKED_CODE]: MESSAGES.maintenanceErrorExpenseLinked,
  [EXPENSE_OTHER_PROPERTY_CODE]: MESSAGES.maintenanceErrorExpenseProperty,
  [FORBIDDEN_CODE]: MESSAGES.portfolioErrorForbidden,
  [INVALID_STATUS_CHANGE_CODE]: MESSAGES.maintenanceErrorStatus,
  [MAINTENANCE_CHANGED_CODE]: MESSAGES.maintenanceErrorChanged,
  [NOT_FOUND_CODE]: MESSAGES.maintenanceErrorMissing,
};

const FIELD_MESSAGES: Record<string, string> = {
  [COMPLETED_DATE_FIELD]: MESSAGES.maintenanceDateEarly,
  [ESTIMATED_AMOUNT_FIELD]: MESSAGES.rentAmountInvalid,
  [PLANNED_DATE_FIELD]: MESSAGES.maintenanceDateEarly,
  [REPORTED_DATE_FIELD]: MESSAGES.rentDateRequired,
  [TITLE_FIELD]: MESSAGES.maintenanceTitleRequired,
};

export function maintenanceFailure(failure: ApiFailure): string {
  if (failure.code === VALIDATION_FAILED_CODE) {
    const field = failure.fields.find((name) => name in FIELD_MESSAGES);

    return field ? FIELD_MESSAGES[field] : MESSAGES.portfolioFieldsInvalid;
  }

  return FAILURE_MESSAGES[failure.code] ?? failureMessage(failure);
}

export function viewMaintenancePath(maintenanceId: string): string {
  return `${VIEW_MAINTENANCE_PATH}?${RECORD_PARAMETER}=${maintenanceId}`;
}

export function editMaintenancePath(maintenanceId: string): string {
  return `${EDIT_MAINTENANCE_PATH}?${RECORD_PARAMETER}=${maintenanceId}`;
}

// Opens the steps with the property already chosen.
export function newMaintenancePath(propertyId: string): string {
  return `${NEW_MAINTENANCE_PATH}?${PROPERTY_PARAMETER}=${propertyId}`;
}

export function isPending(record: Maintenance): boolean {
  return PENDING_STATUSES.includes(record.status);
}

/**
 * Says in whole sentences where a piece of work stands: its status, and the
 * date and the cost that matter for that status.
 */
export function statusSentence(
  record: Maintenance,
  day: (date: string) => string,
): string {
  if (record.status === CANCELLED_STATUS) {
    return `${MESSAGES.maintenanceStatusCancelled}.`;
  }

  if (record.status === COMPLETED_STATUS) {
    const done = record.completedDate
      ? `${MESSAGES.maintenanceCompletedOn} ${day(record.completedDate)}.`
      : `${MESSAGES.maintenanceStatusCompleted}.`;

    return record.actualAmount
      ? `${done} ${MESSAGES.maintenanceCost} ${money(record.actualAmount)}.`
      : done;
  }

  const reported = `${STATUS_LABELS[record.status]}. ${MESSAGES.maintenanceReportedOn} ${day(record.reportedDate)}.`;

  return record.plannedDate
    ? `${reported} ${MESSAGES.maintenancePlannedFor} ${day(record.plannedDate)}.`
    : reported;
}

// What a person typed about a piece of work, before it is checked.
export interface Answers {
  description: string;
  estimate: string;
  plannedDate: string;
  reportedDate: string;
  title: string;
}

export interface AnswerProblems {
  estimate?: string;
  plannedDate?: string;
  reportedDate?: string;
  title?: string;
}

export function titleProblems(title: string): AnswerProblems {
  return title.trim() === ''
    ? { title: MESSAGES.maintenanceTitleRequired }
    : {};
}

export function timingProblems(answers: Answers): AnswerProblems {
  const problems: AnswerProblems = {};

  if (answers.reportedDate === '') {
    problems.reportedDate = MESSAGES.rentDateRequired;
  } else if (
    answers.plannedDate !== '' &&
    answers.plannedDate < answers.reportedDate
  ) {
    problems.plannedDate = MESSAGES.maintenanceDateEarly;
  }

  if (answers.estimate.trim() === '') return problems;

  if (!isMoney(answers.estimate)) {
    problems.estimate = MESSAGES.rentAmountInvalid;
  } else if (toCents(answers.estimate) > MAINTENANCE_ESTIMATE_MAXIMUM) {
    problems.estimate = `${MESSAGES.maintenanceEstimateTooLarge} ${money(MAINTENANCE_ESTIMATE_MAXIMUM)}.`;
  }

  return problems;
}

export function hasProblems(problems: object): boolean {
  return Object.keys(problems).length > 0;
}

function optional(text: string): string | null {
  return text.trim() === '' ? null : text.trim();
}

// The checked answers in the shape the API takes them.
export function fieldsOf(answers: Answers): MaintenanceFields {
  return {
    description: optional(answers.description),
    estimatedAmount:
      answers.estimate.trim() === '' ? null : toCents(answers.estimate),
    plannedDate: optional(answers.plannedDate),
    reportedDate: answers.reportedDate,
    title: answers.title.trim(),
  };
}

// What the work is: a few words, and an optional longer note.
export function WhatFields({
  answers,
  onChange,
  problems,
}: {
  answers: Answers;
  onChange: (changes: Partial<Answers>) => void;
  problems: AnswerProblems;
}): ReactNode {
  return (
    <>
      <TextField
        error={problems.title}
        help={MESSAGES.maintenanceTitleHelp}
        label={MESSAGES.maintenanceTitleLabel}
        maxLength={MAINTENANCE_TITLE_MAXIMUM_LENGTH}
        onChange={(title) => onChange({ title })}
        value={answers.title}
      />
      <TextField
        help={MESSAGES.maintenanceDescriptionHelp}
        label={MESSAGES.expenseDescriptionLabel}
        maxLength={MAINTENANCE_DESCRIPTION_MAXIMUM_LENGTH}
        multiline
        onChange={(description) => onChange({ description })}
        value={answers.description}
      />
    </>
  );
}

// When the work was reported and is planned for, and what it is expected to cost.
export function WhenFields({
  answers,
  onChange,
  problems,
}: {
  answers: Answers;
  onChange: (changes: Partial<Answers>) => void;
  problems: AnswerProblems;
}): ReactNode {
  return (
    <>
      <DateField
        error={problems.reportedDate}
        help={MESSAGES.maintenanceReportedDateHelp}
        label={MESSAGES.maintenanceReportedDateLabel}
        onChange={(reportedDate) => onChange({ reportedDate })}
        value={answers.reportedDate}
      />
      <DateField
        error={problems.plannedDate}
        help={MESSAGES.maintenancePlannedDateHelp}
        label={MESSAGES.maintenancePlannedDateLabel}
        onChange={(plannedDate) => onChange({ plannedDate })}
        value={answers.plannedDate}
      />
      <TextField
        error={problems.estimate}
        help={MESSAGES.maintenanceEstimateHelp}
        inputMode="decimal"
        label={MESSAGES.maintenanceEstimateLabel}
        onChange={(estimate) => onChange({ estimate })}
        value={answers.estimate}
      />
    </>
  );
}

/**
 * A list of maintenance records, each named by its title, with a sentence that
 * says where it stands. The property is named only when the list mixes
 * properties.
 */
export function MaintenanceRows({
  day,
  properties,
  records,
}: {
  day: (date: string) => string;
  properties: readonly Property[] | null;
  records: readonly Maintenance[];
}): ReactNode {
  return (
    <ul className="records">
      {records.map((record) => (
        <li className="records__item" key={record.id}>
          <div className="records__row records__row--wrap">
            <div>
              <p className="records__title">{record.title}</p>
              <p className="records__text">
                {properties
                  ? `${propertyName(properties, record.propertyId)}. `
                  : null}
                {statusSentence(record, day)}
              </p>
            </div>
            <div className="records__actions">
              <Link
                aria-label={`${MESSAGES.maintenanceOpen} ${record.title}`}
                className="button"
                href={viewMaintenancePath(record.id)}
              >
                {MESSAGES.maintenanceOpen}
              </Link>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function BackToMaintenance(): ReactNode {
  return (
    <p>
      <Link className="link" href={MAINTENANCE_PATH}>
        {MESSAGES.maintenanceBackToList}
      </Link>
    </p>
  );
}

export function MaintenanceLoadFailure({
  failure,
  onRetry,
}: {
  failure: ApiFailure;
  onRetry: () => void;
}): ReactNode {
  return (
    <>
      <p className="notice notice--danger" role="alert">
        {maintenanceFailure(failure)}
      </p>
      <div className="form__actions">
        <button className="button" onClick={onRetry} type="button">
          {MESSAGES.retry}
        </button>
      </div>
    </>
  );
}
