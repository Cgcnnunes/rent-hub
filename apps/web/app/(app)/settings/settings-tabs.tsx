'use client';

import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { PagePathEnum } from '../../_lib/paths';

const TABS = [
  { href: PagePathEnum.SETTINGS, label: MESSAGES.preferencesTitle },
  { href: PagePathEnum.ACCOUNT_SETTINGS, label: MESSAGES.accountSettingsTitle },
  { href: PagePathEnum.MEMBERS_SETTINGS, label: MESSAGES.membersTitle },
  { href: PagePathEnum.SECURITY_SETTINGS, label: MESSAGES.securityTitle },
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
