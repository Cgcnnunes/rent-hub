import {
  AreaEnum,
  CURRENCY,
  ContractStatusEnum,
  NotificationKindEnum,
  RenewalStateEnum,
} from '@rent-hub/contracts';
import type {
  AreaAccess,
  Notification,
  Preferences,
} from '@rent-hub/contracts';

import {
  allows,
  currentReminder,
  firstOverdueDay,
  isOverdue,
  overdueRentNotificationId,
  remaining,
  renewalReminderNotificationId,
  renewalState,
} from '../../domain/index.ts';
import { contractParties } from '../contracts/index.ts';
import type { ContractRecord } from '../contracts/index.ts';
import { toBalance } from '../rent/index.ts';
import type { LedgerRecord } from '../rent/index.ts';
import type { RecordPlace } from './ports.ts';

// An alert before the member's read state is added.
export type Alert = Omit<Notification, 'readAt'>;

const NO_DETAILS = {
  daysBefore: null,
  dueDate: null,
  expectedRentId: null,
  noticeDeadline: null,
  remainingAmount: null,
};

export function placeOf(
  record: ContractRecord,
  access: AreaAccess,
  today: string,
): RecordPlace {
  const { property, room } = contractParties(record, access, today);

  return { property, room };
}

// Rent records exist only for contracts that were signed; drafts and cancelled contracts have none.
export function isSigned(record: ContractRecord): boolean {
  return record.status === ContractStatusEnum.SIGNED;
}

function overdueRent(
  record: ContractRecord,
  ledger: LedgerRecord,
  place: RecordPlace,
  today: string,
): Alert[] {
  return ledger.expected
    .map((entry) => toBalance(ledger, entry))
    .filter((balance) => isOverdue(balance, today))
    .map((balance) => ({
      ...NO_DETAILS,
      ...place,
      area: AreaEnum.PAYMENTS,
      contractId: record.id,
      currency: CURRENCY,
      date: firstOverdueDay(balance.dueDate),
      dueDate: balance.dueDate,
      expectedRentId: balance.id,
      id: overdueRentNotificationId(balance.id, balance.dueDate),
      kind: NotificationKindEnum.OVERDUE_RENT,
      remainingAmount: remaining(balance),
    }));
}

function renewalReminder(
  record: ContractRecord,
  place: RecordPlace,
  today: string,
): Alert[] {
  const { noticeDeadline } = record;

  if (
    noticeDeadline === null ||
    renewalState(record) !== RenewalStateEnum.UPCOMING
  ) {
    return [];
  }

  const reminder = currentReminder(
    noticeDeadline,
    record.noticeReminderDays,
    today,
  );

  if (!reminder) return [];

  return [
    {
      ...NO_DETAILS,
      ...place,
      area: AreaEnum.CONTRACTS,
      contractId: record.id,
      currency: CURRENCY,
      date: reminder.date,
      daysBefore: reminder.daysBefore,
      id: renewalReminderNotificationId(
        record.id,
        noticeDeadline,
        reminder.daysBefore,
      ),
      kind: NotificationKindEnum.RENEWAL_REMINDER,
      noticeDeadline,
    },
  ];
}

export interface AlertInputs {
  access: AreaAccess;
  ledgers: Map<string, LedgerRecord>;
  preferences: Preferences;
  records: ContractRecord[];
  today: string;
}

/**
 * The alerts that apply today, for what the member may read and wants to be
 * told about. Newest first.
 */
export function currentAlerts(inputs: AlertInputs): Alert[] {
  const { access, ledgers, preferences, records, today } = inputs;

  const tellsRent =
    preferences.notifyOverdueRent && allows(access[AreaEnum.PAYMENTS], 'read');

  const tellsRenewals =
    preferences.notifyRenewalReminders &&
    allows(access[AreaEnum.CONTRACTS], 'read');

  return records
    .filter(isSigned)
    .flatMap((record) => {
      const place = placeOf(record, access, today);

      const ledger = ledgers.get(record.id);

      return [
        ...(tellsRent && ledger
          ? overdueRent(record, ledger, place, today)
          : []),
        ...(tellsRenewals ? renewalReminder(record, place, today) : []),
      ];
    })
    .sort(
      (first, second) =>
        second.date.localeCompare(first.date) ||
        first.id.localeCompare(second.id),
    );
}
