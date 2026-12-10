'use client';

import { ErrorCodeEnum, NotificationKindEnum } from '@rent-hub/contracts';
import type { ContractParty, Notification } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import type { ReactNode } from 'react';

import { RetryNotice } from '../../_components';

import {
  MIDDAY_SUFFIX,
  SeparatorEnum,
  areaFailureMessage,
  isSingular,
} from '../../_lib';
import type { ApiFailure } from '../../_lib';
import { viewContractPath } from '../contracts';
import { money, viewRentPath } from '../payments';

const MILLISECONDS_PER_DAY = 86_400_000;

const NO_DAYS = 0;

// Sort prefixes that put overdue rent before renewal reminders.
const OVERDUE_RANK = '0';

const REMINDER_RANK = '1';

// Whole days from one calendar day to a later one; negative when it is earlier.
export function daysFrom(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}${MIDDAY_SUFFIX}`) -
      Date.parse(`${from}${MIDDAY_SUFFIX}`)) /
      MILLISECONDS_PER_DAY,
  );
}

// Names the rented space; a name the member cannot read shows as reserved.
export function placeName(
  property: ContractParty,
  room: ContractParty | null,
): string {
  const name = property.name ?? MESSAGES.contractHiddenName;

  return room
    ? `${name}${SeparatorEnum.LABEL}${room.name ?? MESSAGES.contractHiddenName}`
    : name;
}

function renewalTitle(notification: Notification, today: string): string {
  const place = placeName(notification.property, notification.room);

  const left = daysFrom(today, notification.noticeDeadline ?? today);

  if (left <= NO_DAYS) return `${MESSAGES.notificationsRenewalToday} ${place}.`;

  if (isSingular(left))
    return `${MESSAGES.notificationsRenewalOneDay} ${place}.`;

  return `${MESSAGES.notificationsRenewalDaysStart} ${left} ${MESSAGES.notificationsRenewalDaysEnd} ${place}.`;
}

// The alert in one sentence: what happened and where.
export function notificationTitle(
  notification: Notification,
  today: string,
): string {
  if (notification.kind === NotificationKindEnum.RENEWAL_REMINDER) {
    return renewalTitle(notification, today);
  }

  return `${MESSAGES.notificationsOverdueStart} ${placeName(notification.property, notification.room)} ${MESSAGES.notificationsOverdueEnd}`;
}

// The dates and the amount that explain the alert.
export function notificationText(
  notification: Notification,
  day: (date: string) => string,
): string {
  if (notification.kind === NotificationKindEnum.RENEWAL_REMINDER) {
    return `${MESSAGES.notificationsRenewalDeadline} ${day(notification.noticeDeadline ?? notification.date)}.`;
  }

  const due = `${MESSAGES.notificationsOverdueDue} ${day(notification.dueDate ?? notification.date)}.`;

  return notification.remainingAmount === null
    ? due
    : `${due} ${MESSAGES.notificationsOverdueOwed} ${money(notification.remainingAmount)}.`;
}

// Where the member deals with the alert, and the words of the link.
export function notificationAction(notification: Notification): {
  href: string;
  label: string;
} {
  return notification.kind === NotificationKindEnum.RENEWAL_REMINDER
    ? {
        href: viewContractPath(notification.contractId),
        label: MESSAGES.notificationsOpenContract,
      }
    : {
        href: viewRentPath(notification.contractId),
        label: MESSAGES.notificationsOpenRent,
      };
}

// The deadline that comes first decides the order; overdue rent comes before any reminder.
function urgency(notification: Notification): string {
  return notification.kind === NotificationKindEnum.OVERDUE_RENT
    ? `${OVERDUE_RANK}${notification.dueDate ?? notification.date}`
    : `${REMINDER_RANK}${notification.noticeDeadline ?? notification.date}`;
}

export function byUrgency(first: Notification, second: Notification): number {
  return urgency(first).localeCompare(urgency(second));
}

// Says how many alerts are unread: "Tem 3 avisos por ver."
export function unreadSentence(count: number): string {
  const noun = isSingular(count)
    ? MESSAGES.notificationsCountOne
    : MESSAGES.notificationsCountMany;

  return `${MESSAGES.notificationsCountStart} ${count} ${noun}.`;
}

const FAILURE_MESSAGES: Record<string, string> = {
  [ErrorCodeEnum.FORBIDDEN]: MESSAGES.portfolioErrorForbidden,
  [ErrorCodeEnum.NOT_FOUND]: MESSAGES.notificationsGone,
};

export function notificationFailure(failure: ApiFailure): string {
  return areaFailureMessage(failure, FAILURE_MESSAGES);
}

export function NotificationLoadFailure({
  failure,
  onRetry,
}: {
  failure: ApiFailure;
  onRetry: () => void;
}): ReactNode {
  return (
    <RetryNotice message={notificationFailure(failure)} onRetry={onRetry} />
  );
}
