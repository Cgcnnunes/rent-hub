import {
  DASHBOARD_FORECAST_DAYS,
  SCHEDULE_ENTRIES_MAXIMUM,
} from '@rent-hub/contracts';
import type {
  AreaAccess,
  DashboardPlace,
  DatePeriod,
  ForecastEntry,
  RentForecast,
} from '@rent-hub/contracts';

import {
  addDays,
  addMonths,
  effectiveEnd,
  overlap,
  planSchedule,
  remaining,
  scheduledPeriods,
} from '../../domain/index.ts';
import type { ContractRecord } from '../contracts/index.ts';
import { isSigned, placeOf } from '../notifications/index.ts';
import { appliedAmounts, heldBy, toBalance } from '../rent/index.ts';
import type { LedgerRecord } from '../rent/index.ts';

const LAST_DAY_OFFSET = 1;

// A calendar period of a yearly schedule can start up to a year before its due date.
const SCHEDULE_MARGIN_MONTHS = 12;

const NO_PARTIAL_AMOUNTS = { first: null, last: null };

const EMPTY_LEDGER: LedgerRecord = {
  allocations: [],
  deletedPeriods: [],
  deposits: [],
  expected: [],
  receipts: [],
  rentChanges: [],
  reductions: [],
  schedule: null,
  suppressedPeriods: [],
  version: 0,
};

export interface ForecastInput {
  access: AreaAccess;
  contracts: readonly ContractRecord[];
  ledgers: ReadonlyMap<string, LedgerRecord>;
  today: string;
}

interface ContractForecast {
  entries: ForecastEntry[];
  incomplete: boolean;
  unscheduled: DashboardPlace | null;
}

export function forecastWindow(today: string): DatePeriod {
  return {
    endDate: addDays(today, DASHBOARD_FORECAST_DAYS - LAST_DAY_OFFSET),
    startDate: today,
  };
}

function isIn(date: string, period: DatePeriod): boolean {
  return date >= period.startDate && date <= period.endDate;
}

function touches(periods: readonly DatePeriod[], window: DatePeriod): boolean {
  return periods.some((period) => overlap(period, window) !== null);
}

// Recorded rent due in the window that is still owed.
function recorded(
  ledger: LedgerRecord,
  window: DatePeriod,
  place: DashboardPlace,
): ForecastEntry[] {
  return ledger.expected
    .filter((entry) => isIn(entry.dueDate, window))
    .map((entry) => ({
      ...place,
      amount: remaining(toBalance(ledger, entry)),
      dueDate: entry.dueDate,
      estimated: false,
    }))
    .filter((entry) => entry.amount > 0);
}

/**
 * Rent the signed schedule would set in the window, where no recorded,
 * deleted, or suppressed entry already holds the days. Nothing is created.
 */
function estimated(
  ledger: LedgerRecord,
  days: DatePeriod,
  window: DatePeriod,
  place: DashboardPlace,
): ForecastEntry[] {
  const { schedule } = ledger;

  const range = overlap(days, {
    endDate: addMonths(window.endDate, SCHEDULE_MARGIN_MONTHS),
    startDate: addMonths(window.startDate, -SCHEDULE_MARGIN_MONTHS),
  });

  if (!schedule || !range) return [];

  const periods = scheduledPeriods(
    schedule,
    range,
    NO_PARTIAL_AMOUNTS,
    SCHEDULE_ENTRIES_MAXIMUM,
    appliedAmounts(ledger),
  );

  return planSchedule(periods ?? [], heldBy(ledger))
    .entries.filter((period) => isIn(period.dueDate, window))
    .map((period) => ({
      ...place,
      amount: period.amount,
      dueDate: period.dueDate,
      estimated: true,
    }));
}

function contractForecast(
  record: ContractRecord,
  input: ForecastInput,
  window: DatePeriod,
): ContractForecast | null {
  const days = { endDate: effectiveEnd(record), startDate: record.startDate };

  if (!isSigned(record) || !overlap(days, window)) return null;

  const ledger = input.ledgers.get(record.id) ?? EMPTY_LEDGER;

  const place = {
    ...placeOf(record, input.access, input.today),
    contractId: record.id,
  };

  const entries = [
    ...recorded(ledger, window, place),
    ...estimated(ledger, days, window, place),
  ];

  const hasRecorded = ledger.expected.some((entry) =>
    isIn(entry.dueDate, window),
  );

  return {
    entries,
    incomplete: touches(
      [...ledger.deletedPeriods, ...ledger.suppressedPeriods],
      window,
    ),
    unscheduled: !ledger.schedule && !hasRecorded ? place : null,
  };
}

function totalOf(entries: readonly ForecastEntry[]): number {
  return entries.reduce((sum, entry) => sum + entry.amount, 0);
}

/**
 * The rent of the next days from signed contracts and their confirmed
 * periods: recorded rent still owed and estimates from the rent schedule,
 * soonest first. Unconfirmed renewals and drafts are left out.
 */
export function rentForecast(input: ForecastInput): RentForecast {
  const window = forecastWindow(input.today);

  const forecasts = input.contracts
    .map((record) => contractForecast(record, input, window))
    .filter((forecast) => forecast !== null);

  const entries = forecasts
    .flatMap((forecast) => forecast.entries)
    .sort((first, second) => first.dueDate.localeCompare(second.dueDate));

  const recordedTotal = totalOf(entries.filter((entry) => !entry.estimated));

  const estimatedTotal = totalOf(entries.filter((entry) => entry.estimated));

  return {
    entries,
    estimatedTotal,
    from: window.startDate,
    incomplete: forecasts.some((forecast) => forecast.incomplete),
    recordedTotal,
    to: window.endDate,
    total: recordedTotal + estimatedTotal,
    unscheduled: forecasts
      .map((forecast) => forecast.unscheduled)
      .filter((place) => place !== null),
  };
}
