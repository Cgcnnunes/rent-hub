'use client';

import { AREAS } from '@rent-hub/contracts';
import { MESSAGES, formatDate } from '@rent-hub/localization';
import { useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';

import { Card, PageHeader, Panel } from '../../_components/page-header';
import { useSession } from '../../_components/session';
import {
  AREA_LABELS,
  LEVEL_LABELS,
  ROLE_LABELS,
  accountName,
} from '../../_lib/messages';

const MILLISECONDS_PER_MINUTE = 60_000;

function subscribeToMinutes(notify: () => void): () => void {
  const timer = window.setInterval(notify, MILLISECONDS_PER_MINUTE);

  return () => window.clearInterval(timer);
}

function currentMinute(): number {
  return Math.floor(Date.now() / MILLISECONDS_PER_MINUTE);
}

export function DashboardOverview(): ReactNode {
  const { account, preferences } = useSession();

  const minute = useSyncExternalStore(
    subscribeToMinutes,
    currentMinute,
    () => 0,
  );

  return (
    <>
      <PageHeader
        description={MESSAGES.dashboardDescription}
        title={MESSAGES.dashboardTitle}
      />
      <div className="cards">
        <Card
          label={MESSAGES.dashboardAccountLabel}
          value={accountName(account)}
        />
        <Card
          label={MESSAGES.dashboardRoleLabel}
          value={ROLE_LABELS[account.role]}
        />
        <Card
          label={MESSAGES.dashboardTodayLabel}
          value={formatDate(
            new Date(minute * MILLISECONDS_PER_MINUTE),
            preferences,
          )}
        />
      </div>
      <Panel
        description={MESSAGES.dashboardAccessDescription}
        title={MESSAGES.dashboardAccessTitle}
      >
        <table className="table">
          <thead>
            <tr>
              <th scope="col">{MESSAGES.dashboardAreaColumn}</th>
              <th scope="col">{MESSAGES.dashboardLevelColumn}</th>
            </tr>
          </thead>
          <tbody>
            {AREAS.map((area) => (
              <tr key={area}>
                <th scope="row">{AREA_LABELS[area]}</th>
                <td>{LEVEL_LABELS[account.access[area]]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      <Panel title={MESSAGES.dashboardModulesTitle}>
        <p>{MESSAGES.dashboardModulesBody}</p>
      </Panel>
    </>
  );
}
