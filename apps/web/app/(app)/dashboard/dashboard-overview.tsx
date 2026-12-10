'use client';

import { AREAS, TimeZoneEnum } from '@rent-hub/contracts';
import type { ActivityEntry, Dashboard } from '@rent-hub/contracts';
import { LOCALE, MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { PageHeader, Panel, useSession } from '../../_components';
import {
  AREA_LABELS,
  LEVEL_LABELS,
  MIDDAY_SUFFIX,
  PagePathEnum,
  accountName,
  getDashboard,
} from '../../_lib';
import { activitySentence } from '../activity';
import { useDay } from '../contracts';
import { LoadPending, useLoad } from '../properties';
import { ReportLoadFailure } from '../reports';

import {
  Attention,
  Dates,
  Forecast,
  Properties,
  Work,
} from './dashboard-sections';

const LONG_DAY = new Intl.DateTimeFormat(LOCALE, {
  day: 'numeric',
  month: 'long',
  timeZone: TimeZoneEnum.UTC,
  weekday: 'long',
  year: 'numeric',
});

function greeting(today: string): string {
  const date = LONG_DAY.format(new Date(today + MIDDAY_SUFFIX));

  return `${MESSAGES.dashboardGreetingStart} ${date}. ${MESSAGES.dashboardGreetingEnd}`;
}

function RecentActivity({
  entries,
}: {
  entries: readonly ActivityEntry[];
}): ReactNode {
  const { preferences, user } = useSession();

  const moment = new Intl.DateTimeFormat(LOCALE, {
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    month: '2-digit',
    timeZone: preferences.timeZone,
  });

  return (
    <Panel title={MESSAGES.dashboardActivityTitle}>
      {entries.length === 0 ? (
        <p>{MESSAGES.activityEmpty}</p>
      ) : (
        <ul className="records">
          {entries.map((entry) => (
            <li className="records__item" key={entry.id}>
              <p className="records__title">
                {activitySentence(entry, user.id)}
              </p>
              <p className="records__text">
                {moment.format(new Date(entry.occurredAt))}
              </p>
            </li>
          ))}
        </ul>
      )}
      <p>
        <Link className="link" href={PagePathEnum.ACTIVITY}>
          {MESSAGES.dashboardActivityAll}
        </Link>
      </p>
    </Panel>
  );
}

// The sections in order of urgency; each appears only when the member may read it.
function Sections({ dashboard }: { dashboard: Dashboard }): ReactNode {
  const day = useDay();

  const { activity, dates, forecast, maintenance, overdue, properties } =
    dashboard;

  return (
    <>
      {overdue || properties ? (
        <Attention overdue={overdue ?? []} properties={properties ?? []} />
      ) : null}
      {forecast ? <Forecast day={day} forecast={forecast} /> : null}
      {properties ? <Properties properties={properties} /> : null}
      {dates ? <Dates dates={dates} day={day} /> : null}
      {maintenance ? <Work day={day} work={maintenance} /> : null}
      {activity ? <RecentActivity entries={activity} /> : null}
    </>
  );
}

export function DashboardOverview(): ReactNode {
  const { account } = useSession();

  const { retry, state } = useLoad(account.id, () => getDashboard(account.id));

  const dashboard = state.status === 'ready' ? state.data : null;

  return (
    <>
      <PageHeader
        description={dashboard ? greeting(dashboard.today) : ''}
        title={MESSAGES.dashboardTitle}
      />
      <p>
        {MESSAGES.dashboardAccountLabel} <strong>{accountName(account)}</strong>
      </p>
      {state.status === 'ready' ? (
        <Sections dashboard={state.data} />
      ) : (
        <LoadPending
          failure={ReportLoadFailure}
          onRetry={retry}
          state={state}
        />
      )}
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
    </>
  );
}
