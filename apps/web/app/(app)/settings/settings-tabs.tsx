'use client';

import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import {
  ACCOUNT_SETTINGS_PATH,
  MEMBERS_SETTINGS_PATH,
  SECURITY_SETTINGS_PATH,
  SETTINGS_PATH,
} from '../../_components/navigation';

const TABS = [
  { href: SETTINGS_PATH, label: MESSAGES.preferencesTitle },
  { href: ACCOUNT_SETTINGS_PATH, label: MESSAGES.accountSettingsTitle },
  { href: MEMBERS_SETTINGS_PATH, label: MESSAGES.membersTitle },
  { href: SECURITY_SETTINGS_PATH, label: MESSAGES.securityTitle },
];

export function SettingsTabs(): ReactNode {
  const pathname = usePathname();

  return (
    <nav aria-label={MESSAGES.settingsTabsLabel} className="tabs">
      <ul className="tabs__list">
        {TABS.map((tab) => (
          <li key={tab.href}>
            <Link
              aria-current={pathname === tab.href ? 'page' : undefined}
              className="tabs__item"
              href={tab.href}
            >
              {tab.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
