import { addDays } from './contracts.ts';

/**
 * The day Google Cloud's 90-day free trial ends, opened by the owner on 2026-12-14. The malware
 * scanner stops then, and uploads with it, unless the owner moves to a paid account. Remove this
 * file and its reminder once that has happened.
 */
export const SCANNER_TRIAL_END = '2027-03-14';

/* eslint-disable @typescript-eslint/no-magic-numbers -- A list of days reads best as numbers. */
const REMINDER_DAYS_BEFORE: readonly number[] = [30, 14, 7, 1];
/* eslint-enable @typescript-eslint/no-magic-numbers */

/** Whether the owner is reminded on the given date that the trial is about to end. */
export function isTrialReminderDay(date: string): boolean {
  return REMINDER_DAYS_BEFORE.some((days) => addDays(SCANNER_TRIAL_END, -days) === date);
}
