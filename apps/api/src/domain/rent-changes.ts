import type { DatePeriod, RentChangeSkipReason } from '@rent-hub/contracts';

// A rent amount that applies from a day on.
export interface AmountChange {
  amount: number;
  effectiveDate: string;
}

/**
 * The ongoing rent on a day: the amount of the latest change in effect by
 * then, or the base amount when none is.
 */
export function amountOn(
  base: number | null,
  changes: AmountChange[],
  date: string,
): number | null {
  let latest: AmountChange | null = null;

  for (const change of changes) {
    const isInEffect = change.effectiveDate <= date;

    if (
      isInEffect &&
      (latest === null || change.effectiveDate > latest.effectiveDate)
    ) {
      latest = change;
    }
  }

  return latest === null ? base : latest.amount;
}

export interface ChangeCandidate extends DatePeriod {
  amount: number;
  // Whether receipts are allocated to the entry or reductions were agreed on it.
  hasActivity: boolean;
  id: string;
}

export interface SkippedCandidate extends ChangeCandidate {
  reason: RentChangeSkipReason;
}

export interface RentChangePlan {
  skipped: SkippedCandidate[];
  updates: ChangeCandidate[];
}

/**
 * Which expected rent a change of the ongoing amount would rewrite. Only
 * entries whose period starts on or after the effective date are considered.
 * An entry with receipts or reductions is never rewritten, and neither is one
 * whose amount is not the previous ongoing rent, because that amount was
 * agreed separately.
 */
export function planRentChange(
  entries: ChangeCandidate[],
  effectiveDate: string,
  newAmount: number,
  previousAmount: number | null,
): RentChangePlan {
  const plan: RentChangePlan = { skipped: [], updates: [] };

  for (const entry of entries) {
    if (entry.startDate < effectiveDate || entry.amount === newAmount) continue;

    if (entry.hasActivity) {
      plan.skipped.push({ ...entry, reason: 'has_activity' });
    } else if (previousAmount !== null && entry.amount !== previousAmount) {
      plan.skipped.push({ ...entry, reason: 'different_amount' });
    } else {
      plan.updates.push(entry);
    }
  }

  return plan;
}
