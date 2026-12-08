'use client';

import { PAYMENT_METHODS, RENT_NOTE_MAXIMUM_LENGTH } from '@rent-hub/contracts';
import type {
  AllocationRequest,
  ExpectedRent,
  PaymentMethod,
  RentLedger,
  RentReceipt,
  RentReceiptFields,
} from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import { useState } from 'react';
import type { ReactNode } from 'react';

import {
  createRentReceipt,
  suggestAllocation,
  updateRentReceipt,
} from '../../_lib/rent-api';
import {
  DateField,
  fromCents,
  isMoney,
  toCents,
  today,
  useDay,
} from '../contracts/contracts-shared';
import { TextField } from '../properties/portfolio-shared';

import {
  METHOD_LABELS,
  QuestionPanel,
  SelectField,
  money,
  rentFailure,
  rentLabel,
  settle,
  useRequestKey,
} from './rent-shared';
import type { Done } from './rent-shared';

const DETAILS_STEP = 1;

const SHARES_STEP = 2;

const CONFIRM_STEP = 3;

const NO_METHOD = '';

const ZERO_PATTERN = /^0([.,]0{1,2})?$/;

type Shares = Record<string, string>;

type Problems = Record<string, string>;

// What a share field holds, in cents: nothing typed counts as zero, and null means it cannot be read.
function shareOf(text: string): number | null {
  const trimmed = text.trim();

  if (trimmed === '' || ZERO_PATTERN.test(trimmed)) return 0;

  return isMoney(trimmed) ? toCents(trimmed) : null;
}

function ownShare(receipt: RentReceipt | null, rentId: string): number {
  return (
    receipt?.allocations.find(
      (allocation) => allocation.expectedRentId === rentId,
    )?.amount ?? 0
  );
}

function methodOf(value: string): PaymentMethod | null {
  return PAYMENT_METHODS.find((method) => method === value) ?? null;
}

function byDueDate(first: ExpectedRent, second: ExpectedRent): number {
  return first.dueDate.localeCompare(second.dueDate);
}

function toShares(allocations: readonly AllocationRequest[]): Shares {
  return Object.fromEntries(
    allocations.map((allocation) => [
      allocation.expectedRentId,
      fromCents(allocation.amount),
    ]),
  );
}

/**
 * Records money received, or corrects a receipt, one question at a time: how
 * much and when, which rents it pays, and a last look before saving. The oldest
 * unpaid rent is suggested first and nothing is saved before the last step.
 */
export function ReceiptSteps({
  accountId,
  ledger,
  onCancel,
  onDone,
  receipt,
}: {
  accountId: string;
  ledger: RentLedger;
  onCancel: () => void;
  onDone: Done;
  receipt: RentReceipt | null;
}): ReactNode {
  const day = useDay();

  const requestKey = useRequestKey();

  const [step, setStep] = useState(DETAILS_STEP);

  const [amount, setAmount] = useState(fromCents(receipt?.amount ?? null));

  const [date, setDate] = useState(receipt?.receivedDate ?? today());

  const [method, setMethod] = useState<string>(receipt?.method ?? NO_METHOD);

  const [note, setNote] = useState(receipt?.note ?? '');

  const [shares, setShares] = useState<Shares>(
    toShares(receipt?.allocations ?? []),
  );

  const [problems, setProblems] = useState<Problems>({});

  const [error, setError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);

  // What each rent can still take: what it owes, plus what this receipt already pays of it.
  const candidates = ledger.expectedRents
    .map((rent) => ({
      available: rent.remainingAmount + ownShare(receipt, rent.id),
      rent,
    }))
    .filter((candidate) => candidate.available > 0)
    .sort((first, second) => byDueDate(first.rent, second.rent));

  const total = isMoney(amount) ? toCents(amount) : 0;

  const chosenMethod = methodOf(method);

  const allocations: AllocationRequest[] = candidates.flatMap((candidate) => {
    const share = shareOf(shares[candidate.rent.id] ?? '');

    return share ? [{ amount: share, expectedRentId: candidate.rent.id }] : [];
  });

  const allocated = allocations.reduce(
    (sum, allocation) => sum + allocation.amount,
    0,
  );

  const go = (target: number): void => {
    setError(null);

    setProblems({});

    setStep(target);
  };

  const checkDetails = (): void => {
    const found: Problems = {};

    if (!isMoney(amount)) found.amount = MESSAGES.rentAmountInvalid;

    if (date === '') found.date = MESSAGES.rentDateRequired;

    if (Object.keys(found).length > 0) {
      setProblems(found);

      setError(MESSAGES.portfolioFieldsInvalid);

      return;
    }

    // A correction keeps the rents it already pays; the landlord adjusts them on the next step.
    if (receipt) {
      go(SHARES_STEP);

      return;
    }

    setBusy(true);

    setError(null);

    void suggestAllocation(accountId, ledger.contract.id, toCents(amount)).then(
      (result) => {
        setBusy(false);

        if (!result.ok) {
          setError(rentFailure(result));

          return;
        }

        setShares(toShares(result.data));

        go(SHARES_STEP);
      },
    );
  };

  const checkShares = (): void => {
    const found: Problems = {};

    for (const candidate of candidates) {
      const share = shareOf(shares[candidate.rent.id] ?? '');

      if (share === null) {
        found[candidate.rent.id] = MESSAGES.rentAmountInvalid;
      } else if (share > candidate.available) {
        found[candidate.rent.id] = MESSAGES.rentShareTooLarge;
      }
    }

    if (Object.keys(found).length > 0) {
      setProblems(found);

      setError(MESSAGES.portfolioFieldsInvalid);

      return;
    }

    if (allocated > total) {
      setError(MESSAGES.rentSharesExceed);

      return;
    }

    go(CONFIRM_STEP);
  };

  const save = (): void => {
    const fields: RentReceiptFields = {
      amount: total,
      method: chosenMethod,
      note: note.trim() === '' ? null : note.trim(),
      receivedDate: date,
    };

    setBusy(true);

    setError(null);

    const request = receipt
      ? updateRentReceipt(accountId, receipt.id, { ...fields, allocations })
      : createRentReceipt(
          accountId,
          ledger.contract.id,
          fields,
          allocations,
          requestKey({ allocations, fields }),
        );

    void settle(
      request,
      onDone,
      receipt ? MESSAGES.rentReceiptChanged : MESSAGES.rentReceiptSaved,
    ).then((failure) => {
      if (!failure) return;

      setBusy(false);

      setError(rentFailure(failure));
    });
  };

  if (step === DETAILS_STEP) {
    return (
      <QuestionPanel
        busy={busy}
        error={error}
        onBack={onCancel}
        onSubmit={checkDetails}
        step={step}
        submitLabel={MESSAGES.contractContinue}
        title={MESSAGES.rentReceiptStepDetails}
        total={CONFIRM_STEP}
      >
        <TextField
          error={problems.amount}
          help={MESSAGES.contractAmountHelp}
          inputMode="decimal"
          label={MESSAGES.rentReceiptAmountLabel}
          onChange={setAmount}
          value={amount}
        />
        <DateField
          error={problems.date}
          label={MESSAGES.rentReceiptDateLabel}
          onChange={setDate}
          value={date}
        />
        <SelectField
          label={MESSAGES.rentReceiptMethodLabel}
          onChange={setMethod}
          value={method}
        >
          <option value={NO_METHOD}>{MESSAGES.portfolioNotIndicated}</option>
          {PAYMENT_METHODS.map((option) => (
            <option key={option} value={option}>
              {METHOD_LABELS[option]}
            </option>
          ))}
        </SelectField>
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

  if (step === SHARES_STEP) {
    return (
      <QuestionPanel
        backLabel={MESSAGES.contractBack}
        busy={busy}
        error={error}
        onBack={() => go(DETAILS_STEP)}
        onSubmit={checkShares}
        step={step}
        submitLabel={MESSAGES.contractContinue}
        title={`${MESSAGES.rentReceiptStepShares} ${money(total)}?`}
        total={CONFIRM_STEP}
      >
        {candidates.length === 0 ? (
          <p className="notice">{MESSAGES.rentSharesNothingToPay}</p>
        ) : (
          <p>{MESSAGES.rentSharesHelp}</p>
        )}
        {candidates.map((candidate) => (
          <TextField
            error={problems[candidate.rent.id]}
            help={`${MESSAGES.rentEntryRemaining} ${money(candidate.available)}.`}
            inputMode="decimal"
            key={candidate.rent.id}
            label={rentLabel(candidate.rent, day)}
            onChange={(value) =>
              setShares((previous) => ({
                ...previous,
                [candidate.rent.id]: value,
              }))
            }
            value={shares[candidate.rent.id] ?? ''}
          />
        ))}
        <p role="status">
          {MESSAGES.rentSharesLeft}{' '}
          <strong>{money(Math.max(total - allocated, 0))}</strong>
          {total > allocated ? ` ${MESSAGES.rentSharesLeftHelp}` : ''}
        </p>
      </QuestionPanel>
    );
  }

  return (
    <QuestionPanel
      backLabel={MESSAGES.contractBack}
      busy={busy}
      error={error}
      onBack={() => go(SHARES_STEP)}
      onSubmit={save}
      step={step}
      submitLabel={MESSAGES.rentReceiptSave}
      title={MESSAGES.rentReceiptStepConfirm}
      total={CONFIRM_STEP}
    >
      <dl className="preview">
        <div>
          <dt>{MESSAGES.rentReceiptAmountLabel}</dt>
          <dd>{money(total)}</dd>
        </div>
        <div>
          <dt>{MESSAGES.rentReceiptDateLabel}</dt>
          <dd>{day(date)}</dd>
        </div>
        <div>
          <dt>{MESSAGES.rentReceiptMethodLabel}</dt>
          <dd>
            {chosenMethod
              ? METHOD_LABELS[chosenMethod]
              : MESSAGES.portfolioNotIndicated}
          </dd>
        </div>
        {candidates.flatMap((candidate) => {
          const share = shareOf(shares[candidate.rent.id] ?? '');

          return share
            ? [
                <div key={candidate.rent.id}>
                  <dt>{rentLabel(candidate.rent, day)}</dt>
                  <dd>
                    {money(share)}
                    {share === candidate.available
                      ? ` (${MESSAGES.rentShareSettles})`
                      : ''}
                  </dd>
                </div>,
              ]
            : [];
        })}
        <div>
          <dt>{MESSAGES.rentSharesLeft}</dt>
          <dd>{money(total - allocated)}</dd>
        </div>
      </dl>
    </QuestionPanel>
  );
}
