import {
  AreaEnum,
  CALENDAR_EVENT_KINDS,
  CURRENCY,
  CalendarEventKindEnum,
  MaintenanceStatusEnum,
  RenewalStateEnum,
} from '@rent-hub/contracts';
import type {
  Area,
  AreaAccess,
  CalendarEvent,
  CalendarEventKind,
} from '@rent-hub/contracts';

import {
  allows,
  effectiveEnd,
  noticeReminders,
  remaining,
  renewalState,
  rentStatus,
} from '../../domain/index.ts';
import type { ContractRecord } from '../contracts/index.ts';
import type { MaintenanceRecord } from '../maintenance/index.ts';
import type { PropertyRecord } from '../portfolio/index.ts';
import { toBalance } from '../rent/index.ts';
import type { LedgerRecord } from '../rent/index.ts';
import { isSigned, placeOf } from './alerts.ts';
import type { RecordPlace } from './ports.ts';

const ID_SEPARATOR = '-';

// Planned work that is still to be done.
export const PENDING_MAINTENANCE: readonly string[] = [
  MaintenanceStatusEnum.OPEN,
  MaintenanceStatusEnum.IN_PROGRESS,
];

const NO_DETAILS = {
  amount: null,
  contractId: null,
  daysBefore: null,
  expectedRentId: null,
  maintenanceId: null,
  rentStatus: null,
  title: null,
};

export interface CalendarRange {
  from: string;
  to: string;
}

export interface CalendarInputs {
  access: AreaAccess;
  ledgers: Map<string, LedgerRecord>;
  maintenance: MaintenanceRecord[];
  properties: PropertyRecord[];
  range: CalendarRange;
  records: ContractRecord[];
  today: string;
}

function event(
  kind: CalendarEventKind,
  area: Area,
  date: string,
  place: RecordPlace,
  sourceId: string,
): CalendarEvent {
  return {
    ...NO_DETAILS,
    ...place,
    area,
    currency: CURRENCY,
    date,
    id: [kind, sourceId, date].join(ID_SEPARATOR),
    kind,
  };
}

function rentDue(
  record: ContractRecord,
  ledger: LedgerRecord,
  place: RecordPlace,
  today: string,
): CalendarEvent[] {
  return ledger.expected.map((entry) => {
    const balance = toBalance(ledger, entry);

    return {
      ...event(
        CalendarEventKindEnum.RENT_DUE,
        AreaEnum.PAYMENTS,
        entry.dueDate,
        place,
        entry.id,
      ),
      amount: remaining(balance),
      contractId: record.id,
      expectedRentId: entry.id,
      rentStatus: rentStatus(balance, today),
    };
  });
}

function contractDates(
  record: ContractRecord,
  place: RecordPlace,
): CalendarEvent[] {
  const dated = (kind: CalendarEventKind, date: string): CalendarEvent => ({
    ...event(kind, AreaEnum.CONTRACTS, date, place, record.id),
    contractId: record.id,
  });

  const events = [
    dated(CalendarEventKindEnum.CONTRACT_START, record.startDate),
    dated(CalendarEventKindEnum.CONTRACT_END, effectiveEnd(record)),
  ];

  const { noticeDeadline } = record;

  // The deadline and its reminders matter only while the renewal is unresolved.
  if (
    noticeDeadline === null ||
    renewalState(record) !== RenewalStateEnum.UPCOMING
  ) {
    return events;
  }

  const reminders = noticeReminders(
    noticeDeadline,
    record.noticeReminderDays,
    noticeDeadline,
  ).map((reminder) => ({
    ...dated(CalendarEventKindEnum.NOTICE_REMINDER, reminder.date),
    daysBefore: reminder.daysBefore,
  }));

  return [
    ...events,
    ...reminders,
    dated(CalendarEventKindEnum.NOTICE_DEADLINE, noticeDeadline),
  ];
}

function contractEvents(inputs: CalendarInputs): CalendarEvent[] {
  const { access, ledgers, records, today } = inputs;

  const showsContracts = allows(access[AreaEnum.CONTRACTS], 'read');

  const showsRent = allows(access[AreaEnum.PAYMENTS], 'read');

  return records.filter(isSigned).flatMap((record) => {
    const place = placeOf(record, access, today);

    const ledger = ledgers.get(record.id);

    return [
      ...(showsContracts ? contractDates(record, place) : []),
      ...(showsRent && ledger ? rentDue(record, ledger, place, today) : []),
    ];
  });
}

function maintenanceEvents(inputs: CalendarInputs): CalendarEvent[] {
  const { access, maintenance, properties } = inputs;

  if (!allows(access[AreaEnum.MAINTENANCE], 'read')) return [];

  const showsProperty = allows(access[AreaEnum.PROPERTIES], 'read');

  const names = new Map(
    properties.map((property) => [property.id, property.name]),
  );

  return maintenance.flatMap((record) => {
    if (
      record.plannedDate === null ||
      !PENDING_MAINTENANCE.includes(record.status)
    ) {
      return [];
    }

    const place: RecordPlace = {
      property: {
        id: record.propertyId,
        name: showsProperty ? (names.get(record.propertyId) ?? null) : null,
      },
      room: null,
    };

    return [
      {
        ...event(
          CalendarEventKindEnum.MAINTENANCE_PLANNED,
          AreaEnum.MAINTENANCE,
          record.plannedDate,
          place,
          record.id,
        ),
        maintenanceId: record.id,
        title: record.title,
      },
    ];
  });
}

function byDateAndKind(first: CalendarEvent, second: CalendarEvent): number {
  return (
    first.date.localeCompare(second.date) ||
    CALENDAR_EVENT_KINDS.indexOf(first.kind) -
      CALENDAR_EVENT_KINDS.indexOf(second.kind) ||
    first.id.localeCompare(second.id)
  );
}

// The events in the range, both ends included, for what the member may read; earliest first.
export function calendarEvents(inputs: CalendarInputs): CalendarEvent[] {
  const { from, to } = inputs.range;

  return [...contractEvents(inputs), ...maintenanceEvents(inputs)]
    .filter((entry) => entry.date >= from && entry.date <= to)
    .sort(byDateAndKind);
}

// A member sees the calendar when they can read at least one area it shows.
export function readsCalendar(access: AreaAccess): boolean {
  return [AreaEnum.CONTRACTS, AreaEnum.PAYMENTS, AreaEnum.MAINTENANCE].some(
    (area) => allows(access[area], 'read'),
  );
}
