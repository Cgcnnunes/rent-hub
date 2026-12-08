import { MESSAGES } from '@rent-hub/localization';
import type { ReactNode } from 'react';

import { PageHeader } from '../../_components/page-header';

import { SettingsTabs } from './settings-tabs';

export default function SettingsLayout({
  children,
}: {
  children: ReactNode;
}): ReactNode {
  return (
    <>
      <PageHeader
        description={MESSAGES.settingsDescription}
        title={MESSAGES.settingsTitle}
      />
      <SettingsTabs />
      {children}
    </>
  );
}
