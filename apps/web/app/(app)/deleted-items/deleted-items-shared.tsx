'use client';

import {
  ACTIVITY_RESOURCES,
  AccessLevelEnum,
  ActivityResourceEnum,
  ErrorCodeEnum,
} from '@rent-hub/contracts';
import type {
  ActivityResource,
  AreaAccess,
  DeletedItem,
  ResourceReference,
} from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import type { ReactNode } from 'react';

import { RetryNotice } from '../../_components';
import { areaFailureMessage, isSingular, oneOf } from '../../_lib';
import type { ApiFailure } from '../../_lib';
import { dayIn } from '../contracts';
import { daysFrom } from '../notifications';

const NO_DAYS = 0;

// A record with this many days left, or fewer, is shown as urgent.
const URGENT_DAYS = 7;

const ISO_DATES = /\d{4}-\d{2}-\d{2}/g;

const ONLY_AN_ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

// The records that can be deleted; any other kind shows as a plain record.
const KINDS: Partial<Record<ActivityResource, string>> = {
  contract: MESSAGES.deletedKindContract,
  deposit_movement: MESSAGES.deletedKindDepositMovement,
  document: MESSAGES.deletedKindDocument,
  expected_rent: MESSAGES.deletedKindExpectedRent,
  expense: MESSAGES.deletedKindExpense,
  maintenance: MESSAGES.deletedKindMaintenance,
  property: MESSAGES.deletedKindProperty,
  rent_receipt: MESSAGES.deletedKindRentReceipt,
  room: MESSAGES.deletedKindRoom,
  tenant: MESSAGES.deletedKindTenant,
};

// The API composes the names of these records with their dates.
const NAMED_BY_DATE: readonly string[] = [
  ActivityResourceEnum.CONTRACT,
  ActivityResourceEnum.DEPOSIT_MOVEMENT,
  ActivityResourceEnum.EXPECTED_RENT,
  ActivityResourceEnum.RENT_RECEIPT,
];

// A deleted record in the words and days the page shows.
export interface DeletedRecord {
  // The name of the deleted record that must be recovered before this one.
  blockedBy: string | null;
  canRecover: boolean;
  daysLeft: number;
  deletedOn: string;
  item: DeletedItem;
  kind: string;
  mayChange: boolean;
  name: string;
  purgedOn: string;
  urgent: boolean;
}

export interface RecordContext {
  access: AreaAccess;
  day: (date: string) => string;
  timeZone: string;
}

export function isSameRecord(first: ResourceReference, second: ResourceReference): boolean {
  return first.resourceId === second.resourceId && first.resourceType === second.resourceType;
}

function nameOf(item: DeletedItem, day: RecordContext['day']): string {
  // An expense without a description is named by its date alone; other text is left as it was written.
  const isDated = NAMED_BY_DATE.includes(item.resourceType) || ONLY_AN_ISO_DATE.test(item.label);

  return isDated ? item.label.replace(ISO_DATES, (date) => day(date)) : item.label;
}

function kindOf(item: DeletedItem): string {
  const kind = oneOf(ACTIVITY_RESOURCES, item.resourceType);

  return (kind && KINDS[kind]) ?? MESSAGES.deletedKindOther;
}

// Describes the records, the one that disappears first at the top.
export function deletedRecords(
  items: readonly DeletedItem[],
  { access, day, timeZone }: RecordContext,
): DeletedRecord[] {
  const now = dayIn(timeZone, new Date());

  return [...items]
    .sort((first, second) => first.purgeAfter.localeCompare(second.purgeAfter))
    .map((item) => {
      const { parent } = item;

      const deletedParent = parent && items.find((candidate) => isSameRecord(candidate, parent));

      const purgeDay = dayIn(timeZone, new Date(item.purgeAfter));

      const daysLeft = Math.max(NO_DAYS, daysFrom(now, purgeDay));

      const mayChange = access[item.area] === AccessLevelEnum.EDITOR;

      return {
        blockedBy: deletedParent ? nameOf(deletedParent, day) : null,
        canRecover: mayChange && !deletedParent,
        daysLeft,
        deletedOn: day(dayIn(timeZone, new Date(item.deletedAt))),
        item,
        kind: kindOf(item),
        mayChange,
        name: nameOf(item, day),
        purgedOn: day(purgeDay),
        urgent: daysLeft <= URGENT_DAYS,
      };
    });
}

// The time left in a few words: "faltam 2 dias".
export function timeLeft(daysLeft: number): string {
  if (daysLeft === NO_DAYS) return MESSAGES.deletedLeftToday;

  return isSingular(daysLeft)
    ? MESSAGES.deletedLeftOneDay
    : `${MESSAGES.deletedLeftStart} ${daysLeft} ${MESSAGES.deletedLeftEnd}`;
}

// The title of the box for the record that disappears first.
export function urgentTitle(daysLeft: number): string {
  if (daysLeft === NO_DAYS) return MESSAGES.deletedNextToday;

  return isSingular(daysLeft)
    ? MESSAGES.deletedNextOneDay
    : `${MESSAGES.deletedNextStart} ${daysLeft} ${MESSAGES.deletedNextEnd}`;
}

const FAILURE_MESSAGES: Record<string, string> = {
  [ErrorCodeEnum.FORBIDDEN]: MESSAGES.portfolioErrorForbidden,
  [ErrorCodeEnum.NOT_FOUND]: MESSAGES.deletedErrorGone,
  [ErrorCodeEnum.PARENT_DELETED]: MESSAGES.deletedErrorParent,
};

export function deletedItemsFailure(failure: ApiFailure): string {
  return areaFailureMessage(failure, FAILURE_MESSAGES);
}

export function DeletedItemsLoadFailure({
  failure,
  onRetry,
}: {
  failure: ApiFailure;
  onRetry: () => void;
}): ReactNode {
  return <RetryNotice message={deletedItemsFailure(failure)} onRetry={onRetry} />;
}
