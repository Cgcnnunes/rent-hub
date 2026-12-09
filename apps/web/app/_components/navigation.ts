import type { Area, AreaAccess } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';

import { AREA_LABELS } from '../_lib/messages';

export const DASHBOARD_PATH = '/dashboard';

export const SETTINGS_PATH = '/settings';

export const ACCOUNT_SETTINGS_PATH = '/settings/account';

export const SECURITY_SETTINGS_PATH = '/settings/security';

export const MEMBERS_SETTINGS_PATH = '/settings/members';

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

export const PROPERTIES_PATH = '/properties';

export const CONTRACTS_PATH = '/contracts';

export const PAYMENTS_PATH = '/payments';

export const EXPENSES_PATH = '/expenses';

export const MAINTENANCE_PATH = '/maintenance';

export const DOCUMENTS_PATH = '/documents';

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
    href: DASHBOARD_PATH,
    icon: 'dashboard',
    key: 'dashboard',
    label: MESSAGES.dashboardTitle,
    primary: true,
  },
  areaItem('properties', true, PROPERTIES_PATH),
  areaItem('tenants', false),
  areaItem('contracts', true, CONTRACTS_PATH),
  areaItem('payments', true, PAYMENTS_PATH),
  areaItem('expenses', false, EXPENSES_PATH),
  areaItem('maintenance', false, MAINTENANCE_PATH),
  areaItem('documents', false, DOCUMENTS_PATH),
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
    href: SETTINGS_PATH,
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
