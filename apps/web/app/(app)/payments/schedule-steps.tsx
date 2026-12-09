'use client';

import {
  DUE_DAY_MAXIMUM,
  DUE_DAY_MINIMUM,
  FIRST_DUE_MONTH,
  RENT_FREQUENCIES,
  RENT_PERIOD_MONTHS,
  RentFrequencyEnum,
  WEEKDAY_MAXIMUM,
  WEEKDAY_MINIMUM,
} from '@rent-hub/contracts';
import type {
  RentFrequency,
  RentGeneration,
  RentLedger,
  RentScheduleRequest,
  RentSkipReason,
  ScheduledRent,
} from '@rent-hub/contracts';
import { LOCALE, MESSAGES } from '@rent-hub/localization';
import { useId, useState } from 'react';
import type { ReactNode } from 'react';

import { generateRent, previewRentSchedule } from '../../_lib/rent-api';
import {
  fromCents,
  isMoney,
  toCents,
  useDay,
} from '../contracts/contracts-shared';
import { TextField } from '../properties/portfolio-shared';

import {
  QuestionPanel,
  RadioChoice,
  SelectField,
  money,
  periodLabel,
  rentFailure,
} from './rent-shared';
import type { Day, Done } from './rent-shared';

const TERMS_STEP = 1;

const DUE_STEP = 2;

const PREVIEW_STEP = 3;

const WHOLE_NUMBER_PATTERN = /^[0-9]{1,2}$/;

// 1 January 2024 was a Monday, so day n of that month is weekday n.
const REFERENCE_YEAR = 2024;

const REFERENCE_MONTH = 0;

const WEEKDAY_TIME_ZONE = 'UTC';

const SKIP_LABELS: Record<RentSkipReason, string> = {
  deleted: MESSAGES.rentSkipDeleted,
  existing: MESSAGES.rentSkipExisting,
  overlapping: MESSAGES.rentSkipOverlapping,
  suppressed: MESSAGES.rentSkipSuppressed,
};

const FREQUENCY_LABELS: Record<RentFrequency, string> = {
  monthly: MESSAGES.rentFrequencyMonthly,
  quarterly: MESSAGES.rentFrequencyQuarterly,
  semiannual: MESSAGES.rentFrequencySemiannual,
  weekly: MESSAGES.rentFrequencyWeekly,
  yearly: MESSAGES.rentFrequencyYearly,
};

const FREQUENCY_OPTIONS = RENT_FREQUENCIES.map((frequency) => ({
  label: FREQUENCY_LABELS[frequency],
  value: frequency,
}));

type Problems = Partial<Record<'amount' | 'dueDay' | 'first' | 'last', string>>;

function range(first: number, last: number): number[] {
  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

function weekdayName(weekday: number): string {
  return new Intl.DateTimeFormat(LOCALE, {
    timeZone: WEEKDAY_TIME_ZONE,
    weekday: 'long',
  }).format(new Date(Date.UTC(REFERENCE_YEAR, REFERENCE_MONTH, weekday)));
}

function monthsOf(frequency: RentFrequency): number {
  return frequency === RentFrequencyEnum.WEEKLY
    ? FIRST_DUE_MONTH
    : RENT_PERIOD_MONTHS[frequency];
}

function Entries({
  contractStart,
  day,
  entries,
  first,
  last,
}: {
  contractStart: string;
  day: Day;
  entries: ScheduledRent[];
  first: string;
  last: string;
}): ReactNode {
  // Shows the separately agreed amount of a partial period as soon as it is typed.
  const amountOf = (entry: ScheduledRent): number => {
    const typed = entry.periodStart === contractStart ? first : last;

    return entry.isPartial && isMoney(typed) ? toCents(typed) : entry.amount;
  };

  return (
    <ul>
      {entries.map((entry) => (
        <li key={entry.periodStart}>
          <strong>
            {periodLabel(entry.periodStart, entry.periodEnd, day)}
          </strong>
          : {money(amountOf(entry))}. {MESSAGES.rentEntryDueOn}{' '}
          {day(entry.dueDate)}.
          {entry.isPartial ? ` ${MESSAGES.rentSchedulePartial}` : ''}
        </li>
      ))}
    </ul>
  );
}

/**
 * Creates the expected rents of a contract in one go: the amount and how
 * often, the day it is due, and the list to check before anything is created.
 * Periods that already have a rent are left as they are and listed.
 */
export function ScheduleSteps({
  accountId,
  ledger,
  onCancel,
  onDone,
}: {
  accountId: string;
  ledger: RentLedger;
  onCancel: () => void;
  onDone: Done;
}): ReactNode {
  const day = useDay();

  const automaticId = useId();

  const { contract, schedule } = ledger;

  const [step, setStep] = useState(TERMS_STEP);

  const [amount, setAmount] = useState(
    fromCents(schedule?.amount ?? contract.rentAmount),
  );

  const [frequency, setFrequency] = useState<RentFrequency>(
    schedule?.frequency ?? contract.rentFrequency ?? RentFrequencyEnum.MONTHLY,
  );

  const [dueDay, setDueDay] = useState(
    String(schedule?.dueDay ?? DUE_DAY_MINIMUM),
  );

  const [dueWeekday, setDueWeekday] = useState(
    String(schedule?.dueWeekday ?? WEEKDAY_MINIMUM),
  );

  const [dueMonth, setDueMonth] = useState(
    String(schedule?.dueMonth ?? FIRST_DUE_MONTH),
  );

  const [automatic, setAutomatic] = useState(schedule?.automatic ?? true);

  const [first, setFirst] = useState('');

  const [last, setLast] = useState('');

  const [generation, setGeneration] = useState<RentGeneration | null>(null);

  const [problems, setProblems] = useState<Problems>({});

  const [error, setError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);

  const isWeekly = frequency === RentFrequencyEnum.WEEKLY;

  const months = monthsOf(frequency);

  const request = (
    firstAmount: number | null,
    lastAmount: number | null,
  ): RentScheduleRequest => ({
    amount: toCents(amount),
    automatic,
    dueDay: isWeekly ? null : Number(dueDay),
    dueMonth: Math.min(Number(dueMonth), months),
    dueWeekday: isWeekly ? Number(dueWeekday) : null,
    firstPeriodAmount: firstAmount,
    frequency,
    lastPeriodAmount: lastAmount,
  });

  const go = (target: number): void => {
    setError(null);

    setProblems({});

    setStep(target);
  };

  const fail = (found: Problems): void => {
    setProblems(found);

    setError(MESSAGES.portfolioFieldsInvalid);
  };

  const checkTerms = (): void => {
    if (!isMoney(amount)) {
      fail({ amount: MESSAGES.rentAmountInvalid });

      return;
    }

    go(DUE_STEP);
  };

  const checkDue = (): void => {
    const isDay =
      WHOLE_NUMBER_PATTERN.test(dueDay) &&
      Number(dueDay) >= DUE_DAY_MINIMUM &&
      Number(dueDay) <= DUE_DAY_MAXIMUM;

    if (!isWeekly && !isDay) {
      fail({ dueDay: MESSAGES.rentScheduleDueDayInvalid });

      return;
    }

    setBusy(true);

    setError(null);

    void previewRentSchedule(accountId, contract.id, request(null, null)).then(
      (result) => {
        setBusy(false);

        if (!result.ok) {
          setError(rentFailure(result));

          return;
        }

        setGeneration(result.data);

        setFirst('');

        setLast('');

        go(PREVIEW_STEP);
      },
    );
  };

  const create = (): void => {
    const found: Problems = {};

    if (first !== '' && !isMoney(first)) {
      found.first = MESSAGES.rentAmountInvalid;
    }

    if (last !== '' && !isMoney(last)) found.last = MESSAGES.rentAmountInvalid;

    if (Object.keys(found).length > 0) {
      fail(found);

      return;
    }

    setBusy(true);

    setError(null);

    void generateRent(
      accountId,
      contract.id,
      request(
        first === '' ? null : toCents(first),
        last === '' ? null : toCents(last),
      ),
    ).then((result) => {
      if (!result.ok) {
        setBusy(false);

        setError(rentFailure(result));

        return;
      }

      onDone(
        result.data.ledger,
        `${MESSAGES.rentScheduleCreated} ${result.data.generation.entries.length}.`,
      );
    });
  };

  if (step === TERMS_STEP) {
    return (
      <QuestionPanel
        busy={busy}
        error={error}
        onBack={onCancel}
        onSubmit={checkTerms}
        step={step}
        submitLabel={MESSAGES.contractContinue}
        title={MESSAGES.rentScheduleStepTerms}
        total={PREVIEW_STEP}
      >
        <TextField
          error={problems.amount}
          help={MESSAGES.contractAmountHelp}
          inputMode="decimal"
          label={MESSAGES.rentScheduleAmountLabel}
          onChange={setAmount}
          value={amount}
        />
        <RadioChoice
          legend={MESSAGES.rentScheduleFrequencyLabel}
          onChange={setFrequency}
          options={FREQUENCY_OPTIONS}
          value={frequency}
        />
      </QuestionPanel>
    );
  }

  if (step === DUE_STEP) {
    return (
      <QuestionPanel
        backLabel={MESSAGES.contractBack}
        busy={busy}
        error={error}
        onBack={() => go(TERMS_STEP)}
        onSubmit={checkDue}
        step={step}
        submitLabel={MESSAGES.contractContinue}
        title={MESSAGES.rentScheduleStepDue}
        total={PREVIEW_STEP}
      >
        {isWeekly ? (
          <SelectField
            label={MESSAGES.rentScheduleWeekdayLabel}
            onChange={setDueWeekday}
            value={dueWeekday}
          >
            {range(WEEKDAY_MINIMUM, WEEKDAY_MAXIMUM).map((weekday) => (
              <option key={weekday} value={String(weekday)}>
                {weekdayName(weekday)}
              </option>
            ))}
          </SelectField>
        ) : (
          <TextField
            error={problems.dueDay}
            help={MESSAGES.rentScheduleDueDayHelp}
            inputMode="numeric"
            label={MESSAGES.rentScheduleDueDayLabel}
            onChange={setDueDay}
            value={dueDay}
          />
        )}
        {months > FIRST_DUE_MONTH ? (
          <SelectField
            help={MESSAGES.rentScheduleDueMonthHelp}
            label={MESSAGES.rentScheduleDueMonthLabel}
            onChange={setDueMonth}
            value={dueMonth}
          >
            {range(FIRST_DUE_MONTH, months).map((month) => (
              <option key={month} value={String(month)}>
                {month}
                {MESSAGES.rentScheduleOrdinalMonth}
              </option>
            ))}
          </SelectField>
        ) : null}
        <div className="field__check">
          <input
            checked={automatic}
            id={automaticId}
            onChange={(event) => setAutomatic(event.target.checked)}
            type="checkbox"
          />
          <label htmlFor={automaticId}>{MESSAGES.rentScheduleAutomatic}</label>
        </div>
      </QuestionPanel>
    );
  }

  const entries = generation?.entries ?? [];

  const skipped = generation?.skipped ?? [];

  const hasPartialFirst = entries.some(
    (entry) => entry.isPartial && entry.periodStart === contract.startDate,
  );

  const hasPartialLast = entries.some(
    (entry) => entry.isPartial && entry.periodStart !== contract.startDate,
  );

  return (
    <QuestionPanel
      backLabel={MESSAGES.contractBack}
      busy={busy}
      error={error}
      onBack={() => go(DUE_STEP)}
      onSubmit={entries.length > 0 ? create : null}
      step={step}
      submitLabel={MESSAGES.rentScheduleCreate}
      title={MESSAGES.rentScheduleStepPreview}
      total={PREVIEW_STEP}
    >
      {entries.length === 0 ? (
        <p className="notice">{MESSAGES.rentScheduleNothing}</p>
      ) : (
        <>
          <p>
            {MESSAGES.rentScheduleWillCreate} {entries.length}.
          </p>
          <Entries
            contractStart={contract.startDate}
            day={day}
            entries={entries}
            first={first}
            last={last}
          />
        </>
      )}
      {hasPartialFirst ? (
        <TextField
          error={problems.first}
          help={MESSAGES.rentSchedulePartialHelp}
          inputMode="decimal"
          label={MESSAGES.rentScheduleFirstLabel}
          onChange={setFirst}
          value={first}
        />
      ) : null}
      {hasPartialLast ? (
        <TextField
          error={problems.last}
          help={MESSAGES.rentSchedulePartialHelp}
          inputMode="decimal"
          label={MESSAGES.rentScheduleLastLabel}
          onChange={setLast}
          value={last}
        />
      ) : null}
      {skipped.length > 0 ? (
        <>
          <p>{MESSAGES.rentScheduleSkipped}</p>
          <ul>
            {skipped.map((period) => (
              <li key={period.periodStart}>
                <strong>
                  {periodLabel(period.periodStart, period.periodEnd, day)}
                </strong>
                : {SKIP_LABELS[period.reason]}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </QuestionPanel>
  );
}
