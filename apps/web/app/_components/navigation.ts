import type { Area, AreaAccess } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';

import { AREA_LABELS } from '../_lib/messages';
import { PagePathEnum } from '../_lib/paths';

export type IconName =
  | 'activity'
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
  areaItem('notifications', false),
  {
    area: null,
    href: null,
    icon: 'reports',
    key: 'reports',
    label: MESSAGES.navReports,
    primary: false,
  },
  areaItem('activity', false),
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

export function visibleItems(access: AreaAccess): NavigationItem[] {
  return ITEMS.filter(
    (item) => item.area === null || access[item.area] !== 'no_access',
  );
}

export function isCurrent(item: NavigationItem, pathname: string): boolean {
  return (
    item.href !== null &&
    (pathname === item.href || pathname.startsWith(`${item.href}/`))
  );
}
