'use client';

import {
  DEPOSIT_MOVEMENT_KINDS,
  DepositMovementKindEnum,
  ErrorCodeEnum,
  RENT_NOTE_MAXIMUM_LENGTH,
} from '@rent-hub/contracts';
import type {
  DepositBalanceDetails,
  DepositMovementFields,
  DepositMovementKind,
  ExpectedRent,
  ExpectedRentFields,
  RentChange,
  RentChangeSkipReason,
  RentLedger,
} from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import { useState } from 'react';
import type { ReactNode } from 'react';

import type { ApiFailure } from '../../_lib/api';
import {
  addDepositMovement,
  addRentReduction,
  applyRentChange,
  createExpectedRent,
  previewRentChange,
  proposeRentChange,
  updateExpectedRent,
} from '../../_lib/rent-api';
import {
  DateField,
  fromCents,
  isMoney,
  toCents,
  today,
  useDay,
} from '../contracts/contracts-shared';
import { TextField, useLoad } from '../properties/portfolio-shared';

import {
  DEPOSIT_KIND_LABELS,
  QuestionPanel,
  RadioChoice,
  RentLoadFailure,
  money,
  periodLabel,
  rentFailure,
  rentLabel,
  settle,
  useRequestKey,
} from './rent-shared';
import type { Done } from './rent-shared';

type Problems = Record<string, string>;

interface FormProps {
  accountId: string;
  ledger: RentLedger;
  onCancel: () => void;
  onDone: Done;
}

const CHANGE_SKIP_LABELS: Record<RentChangeSkipReason, string> = {
  different_amount: MESSAGES.rentChangeSkipDifferentAmount,
  has_activity: MESSAGES.rentChangeSkipHasActivity,
};

const DEPOSIT_OPTIONS = DEPOSIT_MOVEMENT_KINDS.map((kind) => ({
  label: DEPOSIT_KIND_LABELS[kind],
  value: kind,
}));

function noteOf(text: string): string | null {
  return text.trim() === '' ? null : text.trim();
}

// Shared by the forms of this file: the fields with a problem, the error, and whether a request is out.
function useFormState(): {
  busy: boolean;
  error: string | null;
  invalid: (found: Problems) => boolean;
  problems: Problems;
  send: (request: Promise<ApiFailure | null>) => void;
  setError: (error: string | null) => void;
} {
  const [busy, setBusy] = useState(false);

  const [error, setError] = useState<string | null>(null);

  const [problems, setProblems] = useState<Problems>({});

  return {
    busy,
    error,
    invalid(found) {
      setProblems(found);

      const isInvalid = Object.keys(found).length > 0;

      setError(isInvalid ? MESSAGES.portfolioFieldsInvalid : null);

      return isInvalid;
    },
    problems,
    send(request) {
      setBusy(true);

      setError(null);

      void request.then((failure) => {
        if (!failure) return;

        setBusy(false);

        setError(rentFailure(failure));
      });
    },
    setError,
  };
}

// Adds one expected rent by hand, or changes one.
export function EntryForm({
  accountId,
  ledger,
  onCancel,
  onDone,
  rent,
}: FormProps & { rent: ExpectedRent | null }): ReactNode {
  const form = useFormState();

  const [periodStart, setPeriodStart] = useState(rent?.periodStart ?? '');

  const [periodEnd, setPeriodEnd] = useState(rent?.periodEnd ?? '');

  const [dueDate, setDueDate] = useState(rent?.dueDate ?? '');

  const [amount, setAmount] = useState(
    fromCents(rent?.amount ?? ledger.contract.rentAmount),
  );

  const [note, setNote] = useState(rent?.note ?? '');

  const submit = (): void => {
    const found: Problems = {};

    if (periodStart === '') found.periodStart = MESSAGES.rentDateRequired;

    if (periodEnd === '' || periodEnd < periodStart) {
      found.periodEnd = MESSAGES.rentEntryPeriodEndInvalid;
    }

    if (dueDate === '') found.dueDate = MESSAGES.rentDateRequired;

    if (!isMoney(amount)) found.amount = MESSAGES.rentAmountInvalid;

    if (form.invalid(found)) return;

    const fields: ExpectedRentFields = {
      amount: toCents(amount),
      dueDate,
      note: noteOf(note),
      periodEnd,
      periodStart,
    };

    form.send(
      settle(
        rent
          ? updateExpectedRent(accountId, rent.id, fields)
          : createExpectedRent(accountId, ledger.contract.id, fields),
        onDone,
        rent ? MESSAGES.rentEntryChanged : MESSAGES.rentEntryAdded,
      ),
    );
  };

  return (
    <QuestionPanel
      busy={form.busy}
      error={form.error}
      onBack={onCancel}
      onSubmit={submit}
      submitLabel={MESSAGES.save}
      title={rent ? MESSAGES.rentEntryChangeTitle : MESSAGES.rentEntryAddTitle}
    >
      <DateField
        error={form.problems.periodStart}
        help={MESSAGES.rentEntryPeriodHelp}
        label={MESSAGES.rentEntryPeriodStartLabel}
        onChange={setPeriodStart}
        value={periodStart}
      />
      <DateField
        error={form.problems.periodEnd}
        label={MESSAGES.rentEntryPeriodEndLabel}
        onChange={setPeriodEnd}
        value={periodEnd}
      />
      <DateField
        error={form.problems.dueDate}
        help={MESSAGES.rentEntryDueHelp}
        label={MESSAGES.rentEntryDueLabel}
        onChange={setDueDate}
        value={dueDate}
      />
      <TextField
        error={form.problems.amount}
        help={MESSAGES.contractAmountHelp}
        inputMode="decimal"
        label={MESSAGES.rentEntryAmountLabel}
        onChange={setAmount}
        value={amount}
      />
      <TextField
        label={MESSAGES.rentNoteLabel}
        maxLength={RENT_NOTE_MAXIMUM_LENGTH}
        multiline
        onChange={setNote}
        value={note}
      />
    </QuestionPanel>
  );
}

// Records an agreed discount on one rent: no money changes hands and the original amount stays.
export function ReductionForm({
  accountId,
  onCancel,
  onDone,
  rent,
}: FormProps & { rent: ExpectedRent }): ReactNode {
  const day = useDay();

  const form = useFormState();

  const requestKey = useRequestKey();

  const [amount, setAmount] = useState('');

  const [explanation, setExplanation] = useState('');

  const submit = (): void => {
    const found: Problems = {};

    if (!isMoney(amount)) {
      found.amount = MESSAGES.rentAmountInvalid;
    } else if (toCents(amount) > rent.remainingAmount) {
      found.amount = MESSAGES.rentErrorReductionTooLarge;
    }

    if (explanation.trim() === '') {
      found.explanation = MESSAGES.rentExplanationRequired;
    }

    if (form.invalid(found)) return;

    const fields = {
      amount: toCents(amount),
      explanation: explanation.trim(),
    };

    form.send(
      settle(
        addRentReduction(accountId, rent.id, fields, requestKey(fields)),
        onDone,
        MESSAGES.rentReductionAdded,
      ),
    );
  };

  return (
    <QuestionPanel
      busy={form.busy}
      error={form.error}
      onBack={onCancel}
      onSubmit={submit}
      submitLabel={MESSAGES.rentReductionSave}
      title={`${MESSAGES.rentReductionTitle} ${rentLabel(rent, day)}`}
    >
      <p>{MESSAGES.rentReductionText}</p>
      <TextField
        error={form.problems.amount}
        help={`${MESSAGES.rentEntryRemaining} ${money(rent.remainingAmount)}.`}
        inputMode="decimal"
        label={MESSAGES.rentReductionAmountLabel}
        onChange={setAmount}
        value={amount}
      />
      <TextField
        error={form.problems.explanation}
        label={MESSAGES.rentReductionExplanationLabel}
        maxLength={RENT_NOTE_MAXIMUM_LENGTH}
        multiline
        onChange={setExplanation}
        value={explanation}
      />
    </QuestionPanel>
  );
}

// The warning shown before a deposit record that leaves the tracked balance below zero.
export function negativeDepositWarning(
  balances: DepositBalanceDetails,
): string {
  return `${MESSAGES.rentDepositNegativeNow} ${money(balances.currentBalance)}. ${MESSAGES.rentDepositNegativeAfter} ${money(balances.resultingBalance)}. ${MESSAGES.rentDepositNegativeConfirm}`;
}

/**
 * Records deposit money received, returned, or deducted. A record that would
 * leave the tracked balance negative is refused first: the form then shows the
 * balance it would leave and asks for it to be confirmed.
 */
export function DepositForm({
  accountId,
  ledger,
  onCancel,
  onDone,
}: FormProps): ReactNode {
  const form = useFormState();

  const requestKey = useRequestKey();

  const [kind, setKind] = useState<DepositMovementKind>(
    DepositMovementKindEnum.RECEIVED,
  );

  const [date, setDate] = useState(today());

  const [amount, setAmount] = useState('');

  const [explanation, setExplanation] = useState('');

  const [warning, setWarning] = useState<DepositBalanceDetails | null>(null);

  // Any changed answer withdraws the warning: the balance it showed no longer applies.
  const change =
    <Value,>(set: (value: Value) => void) =>
    (value: Value): void => {
      setWarning(null);

      set(value);
    };

  const submit = (): void => {
    const found: Problems = {};

    if (!isMoney(amount)) found.amount = MESSAGES.rentAmountInvalid;

    if (date === '') found.date = MESSAGES.rentDateRequired;

    if (
      kind === DepositMovementKindEnum.DEDUCTED &&
      explanation.trim() === ''
    ) {
      found.explanation = MESSAGES.rentExplanationRequired;
    }

    if (form.invalid(found)) return;

    const fields: DepositMovementFields = {
      amount: toCents(amount),
      date,
      explanation: noteOf(explanation),
      kind,
    };

    const confirmedBalance = warning?.resultingBalance ?? null;

    form.send(
      settle(
        addDepositMovement(
          accountId,
          ledger.contract.id,
          fields,
          requestKey({ confirmedBalance, fields }),
          confirmedBalance,
        ),
        onDone,
        MESSAGES.rentDepositSaved,
      ).then((failure) => {
        // A newer balance replaces the one shown, so the landlord confirms what is true now.
        setWarning(failure?.balances ?? null);

        return failure;
      }),
    );
  };

  return (
    <QuestionPanel
      busy={form.busy}
      error={warning ? null : form.error}
      onBack={onCancel}
      onSubmit={submit}
      submitLabel={
        warning ? MESSAGES.rentDepositSaveAnyway : MESSAGES.rentDepositSave
      }
      title={MESSAGES.rentDepositTitle}
    >
      <p>{MESSAGES.rentDepositDisclaimer}</p>
      {warning ? (
        <p className="notice notice--danger" role="alert">
          {negativeDepositWarning(warning)}
        </p>
      ) : null}
      <RadioChoice
        legend={MESSAGES.rentDepositKindLabel}
        onChange={change(setKind)}
        options={DEPOSIT_OPTIONS}
        value={kind}
      />
      <TextField
        error={form.problems.amount}
        help={MESSAGES.contractAmountHelp}
        inputMode="decimal"
        label={MESSAGES.rentDepositAmountLabel}
        onChange={change(setAmount)}
        value={amount}
      />
      <DateField
        error={form.problems.date}
        label={MESSAGES.rentDepositDateLabel}
        onChange={change(setDate)}
        value={date}
      />
      <TextField
        error={form.problems.explanation}
        help={MESSAGES.rentDepositExplanationHelp}
        label={MESSAGES.rentDepositExplanationLabel}
        maxLength={RENT_NOTE_MAXIMUM_LENGTH}
        multiline
        onChange={change(setExplanation)}
        value={explanation}
      />
    </QuestionPanel>
  );
}

// Writes down a new rent amount and the day it starts. Nothing changes until it is applied.
export function ChangeForm({
  accountId,
  ledger,
  onCancel,
  onDone,
}: FormProps): ReactNode {
  const form = useFormState();

  const [effectiveDate, setEffectiveDate] = useState('');

  const [newAmount, setNewAmount] = useState('');

  const [noticeSentDate, setNoticeSentDate] = useState('');

  const [note, setNote] = useState('');

  const submit = (): void => {
    const found: Problems = {};

    if (effectiveDate === '') found.effectiveDate = MESSAGES.rentDateRequired;

    if (!isMoney(newAmount)) found.newAmount = MESSAGES.rentAmountInvalid;

    if (form.invalid(found)) return;

    form.send(
      settle(
        proposeRentChange(accountId, ledger.contract.id, {
          effectiveDate,
          newAmount: toCents(newAmount),
          note: noteOf(note),
          noticeSentDate: noticeSentDate === '' ? null : noticeSentDate,
        }),
        onDone,
        MESSAGES.rentChangeProposed,
      ),
    );
  };

  return (
    <QuestionPanel
      busy={form.busy}
      error={form.error}
      onBack={onCancel}
      onSubmit={submit}
      submitLabel={MESSAGES.rentChangeSave}
      title={MESSAGES.rentChangeTitle}
    >
      <p>{MESSAGES.rentChangeText}</p>
      <TextField
        error={form.problems.newAmount}
        help={MESSAGES.contractAmountHelp}
        inputMode="decimal"
        label={MESSAGES.rentChangeAmountLabel}
        onChange={setNewAmount}
        value={newAmount}
      />
      <DateField
        error={form.problems.effectiveDate}
        label={MESSAGES.rentChangeDateLabel}
        onChange={setEffectiveDate}
        value={effectiveDate}
      />
      <DateField
        help={MESSAGES.rentChangeNoticeHelp}
        label={MESSAGES.rentChangeNoticeLabel}
        onChange={setNoticeSentDate}
        value={noticeSentDate}
      />
      <TextField
        label={MESSAGES.rentNoteLabel}
        maxLength={RENT_NOTE_MAXIMUM_LENGTH}
        multiline
        onChange={setNote}
        value={note}
      />
    </QuestionPanel>
  );
}

/**
 * Shows which rents a proposed change would rewrite and which it leaves alone,
 * and applies it to exactly the rents shown. When they changed in the meantime
 * the list is loaded again and nothing is applied.
 */
export function ChangeApply({
  accountId,
  change,
  onCancel,
  onDone,
}: FormProps & { change: RentChange }): ReactNode {
  const day = useDay();

  const form = useFormState();

  const { retry, state } = useLoad(change.id, () =>
    previewRentChange(accountId, change.id),
  );

  if (state.status === 'loading') {
    return (
      <section className="panel">
        <p role="status">{MESSAGES.loading}</p>
      </section>
    );
  }

  if (state.status === 'failed') {
    return (
      <section className="panel">
        <RentLoadFailure failure={state.failure} onRetry={retry} />
      </section>
    );
  }

  const { previousAmount, skipped, updates } = state.data;

  const apply = (): void => {
    form.send(
      settle(
        applyRentChange(
          accountId,
          change.id,
          updates.map((update) => update.expectedRentId),
        ),
        onDone,
        MESSAGES.rentChangeApplied,
      ).then((failure) => {
        if (failure?.code === ErrorCodeEnum.RENT_CHANGE_PREVIEW_OUTDATED)
          retry();

        return failure;
      }),
    );
  };

  return (
    <QuestionPanel
      busy={form.busy}
      error={form.error}
      onBack={onCancel}
      onSubmit={apply}
      submitLabel={MESSAGES.rentChangeApply}
      title={MESSAGES.rentChangeApplyTitle}
    >
      <p>
        {previousAmount === null
          ? `${MESSAGES.rentChangeBecomes} ${money(change.newAmount)}`
          : `${MESSAGES.rentChangeFrom} ${money(previousAmount)} ${MESSAGES.rentChangeTo} ${money(change.newAmount)}`}{' '}
        {MESSAGES.rentChangeStarting} {day(change.effectiveDate)}.{' '}
        {MESSAGES.rentChangeNoUndo}
      </p>
      {updates.length === 0 ? (
        <p className="notice">{MESSAGES.rentChangeNoUpdates}</p>
      ) : (
        <>
          <p>{MESSAGES.rentChangeUpdates}</p>
          <ul>
            {updates.map((update) => (
              <li key={update.expectedRentId}>
                <strong>
                  {periodLabel(update.periodStart, update.periodEnd, day)}
                </strong>
                : {money(update.amount)} → {money(update.newAmount)}
              </li>
            ))}
          </ul>
        </>
      )}
      {skipped.length > 0 ? (
        <>
          <p>{MESSAGES.rentChangeSkipped}</p>
          <ul>
            {skipped.map((skip) => (
              <li key={skip.expectedRentId}>
                <strong>
                  {periodLabel(skip.periodStart, skip.periodEnd, day)}
                </strong>
                : {money(skip.amount)}. {CHANGE_SKIP_LABELS[skip.reason]}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </QuestionPanel>
  );
}
