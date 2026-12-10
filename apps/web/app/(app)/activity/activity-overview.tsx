'use client';

import { ISO_DATE_LOCALE } from '@rent-hub/contracts';
import type { ActivityEntry } from '@rent-hub/contracts';
import { LOCALE, MESSAGES } from '@rent-hub/localization';
import type { ReactNode } from 'react';

import {
  FormError,
  PageHeader,
  Panel,
  useActionStatus,
  useSession,
} from '../../_components';
import { listActivity } from '../../_lib';
import { useDay } from '../contracts';
import { daysFrom } from '../notifications';
import { LoadPending, useLoad } from '../properties';
import { ReportLoadFailure, reportFailure } from '../reports';

import { activityArea, activitySentence } from './activity-sentences';

const TODAY = 0;

const YESTERDAY = 1;

// The calendar day of a moment, as YYYY-MM-DD, in the person's time zone.
function dayIn(timeZone: string, moment: Date): string {
  return new Intl.DateTimeFormat(ISO_DATE_LOCALE, {
    day: '2-digit',
    month: '2-digit',
    timeZone,
    year: 'numeric',
  }).format(moment);
}

// The entries of each day, newest day first, keeping the order of the list.
function byDay(
  entries: readonly ActivityEntry[],
  timeZone: string,
): [string, ActivityEntry[]][] {
  const days = new Map<string, ActivityEntry[]>();

  for (const entry of entries) {
    const day = dayIn(timeZone, new Date(entry.occurredAt));

    days.set(day, [...(days.get(day) ?? []), entry]);
  }

  return [...days.entries()];
}

function DayEntries({
  entries,
  time,
  userId,
}: {
  entries: readonly ActivityEntry[];
  time: Intl.DateTimeFormat;
  userId: string;
}): ReactNode {
  return (
    <ul className="records">
      {entries.map((entry) => (
        <li className="records__item" key={entry.id}>
          <div className="records__row records__row--wrap">
            <p className="records__title">
              <time dateTime={entry.occurredAt}>
                {time.format(new Date(entry.occurredAt))}
              </time>{' '}
              {activitySentence(entry, userId)}
            </p>
            <p className="records__text">{activityArea(entry)}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function ActivityOverview(): ReactNode {
  const { account, preferences, user } = useSession();

  const day = useDay();

  const { busy, error, setBusy, setError } = useActionStatus();

  const { retry, setData, state } = useLoad(account.id, () =>
    listActivity(account.id, null),
  );

  const { timeZone } = preferences;

  const now = dayIn(timeZone, new Date());

  const time = new Intl.DateTimeFormat(LOCALE, {
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  });

  const loaded = state.status === 'ready' ? state.data : null;

  const cursor = loaded?.nextCursor ?? null;

  const dayTitle = (date: string): string => {
    const ago = daysFrom(date, now);

    if (ago === TODAY) return MESSAGES.activityToday;

    return ago === YESTERDAY ? MESSAGES.activityYesterday : day(date);
  };

  const showOlder = (older: string) => {
    setBusy(true);
    setError(null);

    void listActivity(account.id, older).then((result) => {
      setBusy(false);

      if (!result.ok) {
        setError(reportFailure(result));

        return;
      }

      if (loaded) {
        setData({
          entries: [...loaded.entries, ...result.data.entries],
          nextCursor: result.data.nextCursor,
        });
      }
    });
  };

  return (
    <>
      <PageHeader
        description={MESSAGES.activityDescription}
        title={MESSAGES.areaActivity}
      />
      {state.status === 'ready' ? null : (
        <LoadPending
          failure={ReportLoadFailure}
          onRetry={retry}
          state={state}
        />
      )}
      {loaded?.entries.length === 0 ? (
        <p className="notice" role="status">
          {MESSAGES.activityEmpty}
        </p>
      ) : null}
      {byDay(loaded?.entries ?? [], timeZone).map(([date, entries]) => (
        <Panel key={date} title={dayTitle(date)}>
          <DayEntries entries={entries} time={time} userId={user.id} />
        </Panel>
      ))}
      <FormError message={error} />
      {cursor ? (
        <p>
          <button
            className="button"
            disabled={busy}
            onClick={() => showOlder(cursor)}
            type="button"
          >
            {busy ? MESSAGES.activityMoreLoading : MESSAGES.activityMore}
          </button>
        </p>
      ) : null}
    </>
  );
}
