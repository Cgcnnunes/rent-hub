import { CURRENCY } from '@rent-hub/contracts';
import type {
  AreaAccess,
  DatePeriod,
  OverdueRentEntry,
  PaymentReport,
  RentFigures,
  RentGap,
  RentMonthFigures,
} from '@rent-hub/contracts';

import {
  effectiveEnd,
  isOverdue,
  monthOf,
  monthsOf,
  overlap,
  remaining,
  uncoveredSpans,
  yearPeriod,
} from '../../domain/index.ts';
import type { ContractRecord } from '../contracts/index.ts';
import { isSigned, placeOf } from '../notifications/index.ts';
import { toBalance } from '../rent/index.ts';
import type { LedgerRecord } from '../rent/index.ts';

export interface PaymentReportInput {
  access: AreaAccess;
  // The contracts the report covers, already limited to the chosen property.
  contracts: readonly ContractRecord[];
  ledgers: ReadonlyMap<string, LedgerRecord>;
  today: string;
  year: number;
}

const NO_FIGURES: RentFigures = {
  netRentDue: 0,
  originalRent: 0,
  received: 0,
  reductions: 0,
};

function isIn(date: string, period: DatePeriod): boolean {
  return date >= period.startDate && date <= period.endDate;
}

function addTo(
  months: Map<string, RentFigures>,
  date: string,
  change: Partial<RentFigures>,
): void {
  const month = monthOf(date);

  const figures = months.get(month) ?? NO_FIGURES;

  months.set(month, {
    netRentDue: figures.netRentDue + (change.netRentDue ?? 0),
    originalRent: figures.originalRent + (change.originalRent ?? 0),
    received: figures.received + (change.received ?? 0),
    reductions: figures.reductions + (change.reductions ?? 0),
  });
}

// Adds a ledger's rent by due date and its receipts, each once, by received date.
function addLedger(
  months: Map<string, RentFigures>,
  ledger: LedgerRecord,
  year: DatePeriod,
): void {
  for (const entry of ledger.expected) {
    if (!isIn(entry.dueDate, year)) continue;

    const { reducedAmount } = toBalance(ledger, entry);

    addTo(months, entry.dueDate, {
      netRentDue: entry.amount - reducedAmount,
      originalRent: entry.amount,
      reductions: reducedAmount,
    });
  }

  for (const receipt of ledger.receipts) {
    if (isIn(receipt.receivedDate, year)) {
      addTo(months, receipt.receivedDate, { received: receipt.amount });
    }
  }
}

// The rent of a contract that is overdue today, with what is still owed.
export function overdueOf(
  record: ContractRecord,
  ledger: LedgerRecord,
  input: Pick<PaymentReportInput, 'access' | 'today'>,
): OverdueRentEntry[] {
  const place = placeOf(record, input.access, input.today);

  return ledger.expected
    .map((entry) => toBalance(ledger, entry))
    .filter((balance) => isOverdue(balance, input.today))
    .map((balance) => ({
      ...place,
      contractId: record.id,
      dueDate: balance.dueDate,
      expectedRentId: balance.id,
      remainingAmount: remaining(balance),
    }));
}

/**
 * The days of a signed contract with a rent frequency, inside the year and
 * up to today, that no recorded, deleted, or suppressed entry covers.
 */
function gapsOf(
  record: ContractRecord,
  ledger: LedgerRecord | undefined,
  input: PaymentReportInput,
): RentGap[] {
  if (!isSigned(record) || record.rentFrequency === null) return [];

  const end = effectiveEnd(record);

  const term = {
    endDate: end < input.today ? end : input.today,
    startDate: record.startDate,
  };

  const range = overlap(yearPeriod(input.year), term);

  if (!range) return [];

  const covered = [
    ...(ledger?.expected ?? []),
    ...(ledger?.deletedPeriods ?? []),
    ...(ledger?.suppressedPeriods ?? []),
  ];

  const place = placeOf(record, input.access, input.today);

  return uncoveredSpans(range, covered).map((span) => ({
    ...place,
    ...span,
    contractId: record.id,
  }));
}

export function byDueDate(
  first: OverdueRentEntry,
  second: OverdueRentEntry,
): number {
  return first.dueDate.localeCompare(second.dueDate);
}

function byStart(first: RentGap, second: RentGap): number {
  return first.startDate.localeCompare(second.startDate);
}

function total(months: readonly RentMonthFigures[]): RentFigures {
  return months.reduce<RentFigures>(
    (sum, month) => ({
      netRentDue: sum.netRentDue + month.netRentDue,
      originalRent: sum.originalRent + month.originalRent,
      received: sum.received + month.received,
      reductions: sum.reductions + month.reductions,
    }),
    NO_FIGURES,
  );
}

/**
 * Rent due by due date and rent received by received date, month by month,
 * with what is overdue today and the gaps in the recorded rent. Deposits are
 * kept apart and are not counted.
 */
export function paymentReport(input: PaymentReportInput): PaymentReport {
  const year = yearPeriod(input.year);

  const byMonth = new Map<string, RentFigures>();

  const overdue: OverdueRentEntry[] = [];

  const gaps: RentGap[] = [];

  for (const record of input.contracts) {
    const ledger = input.ledgers.get(record.id);

    if (ledger) {
      addLedger(byMonth, ledger, year);
      overdue.push(...overdueOf(record, ledger, input));
    }

    gaps.push(...gapsOf(record, ledger, input));
  }

  const months = monthsOf(input.year).map((month) => ({
    ...(byMonth.get(month) ?? NO_FIGURES),
    month,
  }));

  return {
    currency: CURRENCY,
    gaps: gaps.sort(byStart),
    months,
    overdue: overdue.sort(byDueDate),
    overdueTotal: overdue.reduce(
      (sum, entry) => sum + entry.remainingAmount,
      0,
    ),
    totals: total(months),
    year: input.year,
  };
}
