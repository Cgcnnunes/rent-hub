import {
  CURRENCY,
  HttpMethodEnum,
  MAINTENANCE_STATUSES,
} from '@rent-hub/contracts';
import type {
  Dashboard,
  DashboardMaintenance,
  DashboardPlace,
  DashboardProperty,
  ForecastEntry,
  RentForecast,
} from '@rent-hub/contracts';

import {
  apiRequest,
  dataOf,
  isObject,
  isOptionalNumber,
  isOptionalText,
} from './api';
import type { ApiResult } from './api';
import { allOf, oneOf, partyOf } from './contracts-api';
import { calendarEventOf, roomOf } from './notifications-api';
import { activityEntryOf, overdueEntryOf } from './reports-api';

// A section the member cannot read is null; anything else must parse.
function sectionOf<Item>(
  value: unknown,
  parse: (entry: unknown) => Item | null,
): Item[] | null | undefined {
  return value === null ? null : (allOf(value, parse) ?? undefined);
}

function placeOf(value: unknown): DashboardPlace | null {
  if (!isObject(value) || typeof value.contractId !== 'string') return null;

  const property = partyOf(value.property);

  const room = roomOf(value.room);

  return property && (room !== null || value.room === null)
    ? { contractId: value.contractId, property, room }
    : null;
}

function forecastEntryOf(value: unknown): ForecastEntry | null {
  const place = placeOf(value);

  if (!place || !isObject(value)) return null;

  const { amount, dueDate, estimated } = value;

  return typeof amount === 'number' &&
    typeof dueDate === 'string' &&
    typeof estimated === 'boolean'
    ? { ...place, amount, dueDate, estimated }
    : null;
}

function forecastOf(value: unknown): RentForecast | null {
  if (!isObject(value)) return null;

  const entries = allOf(value.entries, forecastEntryOf);

  const unscheduled = allOf(value.unscheduled, placeOf);

  const { estimatedTotal, from, incomplete, recordedTotal, to, total } = value;

  return entries &&
    unscheduled &&
    typeof estimatedTotal === 'number' &&
    typeof from === 'string' &&
    typeof incomplete === 'boolean' &&
    typeof recordedTotal === 'number' &&
    typeof to === 'string' &&
    typeof total === 'number'
    ? {
        entries,
        estimatedTotal,
        from,
        incomplete,
        recordedTotal,
        to,
        total,
        unscheduled,
      }
    : null;
}

function propertyOf(value: unknown): DashboardProperty | null {
  if (!isObject(value)) return null;

  const { activeContracts, id, name, renewalsPending } = value;

  const { roomCount, roomsRented, wholeRented } = value;

  return typeof activeContracts === 'number' &&
    typeof id === 'string' &&
    typeof name === 'string' &&
    typeof renewalsPending === 'number' &&
    typeof roomCount === 'number' &&
    typeof roomsRented === 'number' &&
    typeof wholeRented === 'boolean'
    ? {
        activeContracts,
        id,
        name,
        renewalsPending,
        roomCount,
        roomsRented,
        wholeRented,
      }
    : null;
}

function maintenanceOf(value: unknown): DashboardMaintenance | null {
  if (!isObject(value)) return null;

  const property = partyOf(value.property);

  const status = oneOf(MAINTENANCE_STATUSES, value.status);

  const { id, plannedDate, reportedDate, title } = value;

  return property &&
    status &&
    typeof id === 'string' &&
    isOptionalText(plannedDate) &&
    typeof reportedDate === 'string' &&
    typeof title === 'string'
    ? { id, plannedDate, property, reportedDate, status, title }
    : null;
}

export function dashboardOf(value: unknown): Dashboard | null {
  if (!isObject(value) || value.currency !== CURRENCY) return null;

  const sections = {
    activity: sectionOf(value.activity, activityEntryOf),
    dates: sectionOf(value.dates, calendarEventOf),
    maintenance: sectionOf(value.maintenance, maintenanceOf),
    overdue: sectionOf(value.overdue, overdueEntryOf),
    properties: sectionOf(value.properties, propertyOf),
  };

  const forecast = value.forecast === null ? null : forecastOf(value.forecast);

  const { overdueTotal, today } = value;

  const complete =
    Object.values(sections).every((section) => section !== undefined) &&
    (forecast !== null || value.forecast === null) &&
    isOptionalNumber(overdueTotal) &&
    typeof today === 'string';

  return complete
    ? {
        activity: sections.activity ?? null,
        currency: CURRENCY,
        dates: sections.dates ?? null,
        forecast,
        maintenance: sections.maintenance ?? null,
        overdue: sections.overdue ?? null,
        overdueTotal,
        properties: sections.properties ?? null,
        today,
      }
    : null;
}

// The dashboard of the account, with only the sections the member may read.
export function getDashboard(accountId: string): Promise<ApiResult<Dashboard>> {
  return apiRequest(
    HttpMethodEnum.GET,
    `/accounts/${accountId}/dashboard`,
    (value) => dashboardOf(dataOf(value)),
  );
}
