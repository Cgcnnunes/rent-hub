import {
  CalendarEventKindEnum,
  DASHBOARD_FORECAST_DAYS,
} from '@rent-hub/contracts';
import type {
  CalendarEvent,
  DashboardMaintenance,
  DashboardProperty,
} from '@rent-hub/contracts';

import { addDays, effectiveEnd, isRenewalPending } from '../../domain/index.ts';
import type { ContractRecord } from '../contracts/index.ts';
import type { MaintenanceRecord } from '../maintenance/index.ts';
import { PENDING_MAINTENANCE, isSigned } from '../notifications/index.ts';
import type { PropertyRecord } from '../portfolio/index.ts';

// Sort results: work without a planned date goes after planned work.
const LATER = 1;

const SOONER = -1;

// Signed contracts that hold their space today; an early end counts.
function runsToday(record: ContractRecord, today: string): boolean {
  return (
    isSigned(record) &&
    record.startDate <= today &&
    today <= effectiveEnd(record)
  );
}

// An undecided renewal of a contract whose scheduled end is near.
function awaitsRenewal(record: ContractRecord, today: string): boolean {
  return (
    isRenewalPending(record) &&
    record.currentEndDate <= addDays(today, DASHBOARD_FORECAST_DAYS)
  );
}

function propertyToday(
  property: PropertyRecord,
  running: readonly ContractRecord[],
  today: string,
): DashboardProperty {
  const own = running.filter((record) => record.propertyId === property.id);

  const rooms = new Set(
    own.flatMap((record) => (record.roomId === null ? [] : [record.roomId])),
  );

  return {
    activeContracts: own.length,
    id: property.id,
    name: property.name,
    renewalsPending: own.filter((record) => awaitsRenewal(record, today))
      .length,
    roomCount: property.roomCount,
    roomsRented: rooms.size,
    wholeRented: own.some((record) => record.roomId === null),
  };
}

/**
 * What is rented today in each active property: the whole property, or the
 * rooms that have a running contract. One rented room does not make the
 * others rented.
 */
export function occupancy(
  properties: readonly PropertyRecord[],
  contracts: readonly ContractRecord[],
  today: string,
): DashboardProperty[] {
  const running = contracts.filter((record) => runsToday(record, today));

  return properties.map((property) => propertyToday(property, running, today));
}

function byPlannedDate(
  first: DashboardMaintenance,
  second: DashboardMaintenance,
): number {
  if (first.plannedDate !== second.plannedDate) {
    if (first.plannedDate === null) return LATER;

    if (second.plannedDate === null) return SOONER;

    return first.plannedDate.localeCompare(second.plannedDate);
  }

  return first.reportedDate.localeCompare(second.reportedDate);
}

// Work still to do: planned work by its date first, then the rest by the date it was reported.
export function openMaintenance(
  records: readonly MaintenanceRecord[],
  names: ReadonlyMap<string, string> | null,
): DashboardMaintenance[] {
  return records
    .filter((record) => PENDING_MAINTENANCE.includes(record.status))
    .map((record) => ({
      id: record.id,
      plannedDate: record.plannedDate,
      property: {
        id: record.propertyId,
        name: names?.get(record.propertyId) ?? null,
      },
      reportedDate: record.reportedDate,
      status: record.status,
      title: record.title,
    }))
    .sort(byPlannedDate);
}

// Contract and maintenance dates; rent due is shown in the forecast instead.
export function importantDates(
  events: readonly CalendarEvent[],
): CalendarEvent[] {
  return events.filter(
    (event) => event.kind !== CalendarEventKindEnum.RENT_DUE,
  );
}
