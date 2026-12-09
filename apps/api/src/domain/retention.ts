import { MillisecondsPerEnum } from '@rent-hub/contracts';

export const RECOVERY_DAYS = 30;

export const ACTIVITY_RETENTION_DAYS = 365;

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * MillisecondsPerEnum.DAY);
}

export function purgeDeadline(deletedAt: Date): Date {
  return addDays(deletedAt, RECOVERY_DAYS);
}

export function isRecoverable(purgeAfter: string, now: Date): boolean {
  return new Date(purgeAfter) > now;
}

export function activityCutoff(now: Date): Date {
  return addDays(now, -ACTIVITY_RETENTION_DAYS);
}
