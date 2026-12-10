import { AccessLevelEnum, AreaEnum } from '@rent-hub/contracts';
import type { Area, AreaAccess } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';

import { AREA_LABELS, PagePathEnum } from '../_lib';

export type IconName =
  | 'activity'
  | 'calendar'
  | 'contracts'
  | 'dashboard'
  | 'deleted'
  | 'documents'
  | 'expenses'
  | 'maintenance'
  | 'more'
  | 'notifications'
  | 'payments'
  | 'properties'
  | 'reports'
  | 'settings'
  | 'tenants';

export interface NavigationItem {
  area: Area | null;
  href: string | null;
  icon: IconName;
  key: string;
  label: string;
  primary: boolean;
  // Shown only when the member can read at least one of these areas.
  readsAnyOf?: readonly Area[];
}

function areaItem(
  area: Area,
  primary: boolean,
  href: string | null = null,
): NavigationItem {
  return {
    area,
    href,
    icon: area,
    key: area,
    label: AREA_LABELS[area],
    primary,
  };
}

// The areas whose dates the calendar shows.
const CALENDAR_AREAS: readonly Area[] = [
  AreaEnum.CONTRACTS,
  AreaEnum.PAYMENTS,
  AreaEnum.MAINTENANCE,
];

// The areas whose figures the reports show.
const REPORT_AREAS: readonly Area[] = [
  AreaEnum.PAYMENTS,
  AreaEnum.EXPENSES,
  AreaEnum.PROPERTIES,
];

const ITEMS: NavigationItem[] = [
  {
    area: null,
    href: PagePathEnum.DASHBOARD,
    icon: 'dashboard',
    key: 'dashboard',
    label: MESSAGES.dashboardTitle,
    primary: true,
  },
  areaItem('properties', true, PagePathEnum.PROPERTIES),
  areaItem('tenants', false),
  areaItem('contracts', true, PagePathEnum.CONTRACTS),
  areaItem('payments', true, PagePathEnum.PAYMENTS),
  areaItem('expenses', false, PagePathEnum.EXPENSES),
  areaItem('maintenance', false, PagePathEnum.MAINTENANCE),
  areaItem('documents', false, PagePathEnum.DOCUMENTS),
  areaItem('notifications', false, PagePathEnum.NOTIFICATIONS),
  {
    area: null,
    href: PagePathEnum.CALENDAR,
    icon: 'calendar',
    key: 'calendar',
    label: MESSAGES.calendarTitle,
    primary: false,
    readsAnyOf: CALENDAR_AREAS,
  },
  {
    area: null,
    href: PagePathEnum.REPORTS,
    icon: 'reports',
    key: 'reports',
    label: MESSAGES.navReports,
    primary: false,
    readsAnyOf: REPORT_AREAS,
  },
  areaItem('activity', false, PagePathEnum.ACTIVITY),
  {
    area: null,
    href: null,
    icon: 'deleted',
    key: 'deleted',
    label: MESSAGES.navDeletedItems,
    primary: false,
  },
  {
    area: null,
    href: PagePathEnum.SETTINGS,
    icon: 'settings',
    key: 'settings',
    label: MESSAGES.navSettings,
    primary: false,
  },
];

function reads(access: AreaAccess, area: Area): boolean {
  return access[area] !== AccessLevelEnum.NO_ACCESS;
}

export function visibleItems(access: AreaAccess): NavigationItem[] {
  return ITEMS.filter(
    (item) =>
      (item.area === null || reads(access, item.area)) &&
      (item.readsAnyOf?.some((area) => reads(access, area)) ?? true),
  );
}

export function isCurrent(item: NavigationItem, pathname: string): boolean {
  return (
    item.href !== null &&
    (pathname === item.href || pathname.startsWith(`${item.href}/`))
  );
}
