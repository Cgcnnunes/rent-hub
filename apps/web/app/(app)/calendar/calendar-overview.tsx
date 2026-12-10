'use client';

import { CalendarEventKindEnum, TimeZoneEnum } from '@rent-hub/contracts';
import type { CalendarEvent, CalendarEventKind } from '@rent-hub/contracts';
import { LOCALE, MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { PageHeader, Panel, useSession } from '../../_components';
import { MIDDAY_SUFFIX, SeparatorEnum, listCalendar } from '../../_lib';
import type { CalendarRange } from '../../_lib';
import { today, useDay, viewContractPath } from '../contracts';
import { viewMaintenancePath } from '../maintenance';
import { NotificationLoadFailure, daysFrom, placeName } from '../notifications';
import { money, viewRentPath } from '../payments';
import { LoadPending, useLoad } from '../properties';

const DATE_SEPARATOR = '-';

const FIRST_DAY = '01';

// The length of YYYY-MM and of YYYY-MM-DD.
const YEAR_MONTH_LENGTH = 7;

const ISO_DATE_LENGTH = 10;

const TODAY = 0;

const PREVIOUS_MONTH = -1;

const NEXT_MONTH = 1;

const NO_AMOUNT = 0;

const MONTH_NAME = new Intl.DateTimeFormat(LOCALE, {
  month: 'long',
  timeZone: TimeZoneEnum.UTC,
  year: 'numeric',
});

// The first day of the month of a calendar day, as YYYY-MM-01.
export function monthOf(date: string): string {
  return `${date.slice(0, YEAR_MONTH_LENGTH)}${DATE_SEPARATOR}${FIRST_DAY}`;
}

function isoDay(date: Date): string {
  return date.toISOString().slice(0, ISO_DATE_LENGTH);
}

// The first day of the month before or after.
export function shiftMonth(month: string, months: number): string {
  const date = new Date(`${month}${MIDDAY_SUFFIX}`);

  date.setUTCMonth(date.getUTCMonth() + months);

  return isoDay(date);
}

// Every day of the month, both ends included.
export function monthRange(month: string): CalendarRange {
  const last = new Date(`${shiftMonth(month, NEXT_MONTH)}${MIDDAY_SUFFIX}`);

  last.setUTCDate(last.getUTCDate() - NEXT_MONTH);

  return { from: month, to: isoDay(last) };
}

function rentSentence(event: CalendarEvent): string {
  return event.amount === null || event.amount === NO_AMOUNT
    ? `${MESSAGES.calendarRentDue} ${MESSAGES.calendarRentSettled}`
    : `${MESSAGES.calendarRentDue} ${MESSAGES.calendarRentOwed} ${money(event.amount)}.`;
}

const SENTENCES: Record<CalendarEventKind, (event: CalendarEvent) => string> = {
  contract_end: () => MESSAGES.calendarContractEnd,
  contract_start: () => MESSAGES.calendarContractStart,
  maintenance_planned: (event) =>
    `${MESSAGES.calendarMaintenancePlanned} ${event.title ?? ''}.`,
  notice_deadline: () => MESSAGES.calendarNoticeDeadline,
  notice_reminder: (event) =>
    `${MESSAGES.calendarNoticeReminderStart} ${event.daysBefore ?? ''} ${MESSAGES.calendarNoticeReminderEnd}`,
  rent_due: rentSentence,
};

// The event in one sentence, without its place.
export function calendarSentence(event: CalendarEvent): string {
  return SENTENCES[event.kind](event);
}

// The page that shows the record behind the event.
function eventPath(event: CalendarEvent): string | null {
  if (event.kind === CalendarEventKindEnum.MAINTENANCE_PLANNED) {
    return event.maintenanceId
      ? viewMaintenancePath(event.maintenanceId)
      : null;
  }

  if (!event.contractId) return null;

  return event.kind === CalendarEventKindEnum.RENT_DUE
    ? viewRentPath(event.contractId)
    : viewContractPath(event.contractId);
}

// The events of each day, in the order of the days.
function byDay(events: readonly CalendarEvent[]): [string, CalendarEvent[]][] {
  const days = new Map<string, CalendarEvent[]>();

  for (const event of events) {
    days.set(event.date, [...(days.get(event.date) ?? []), event]);
  }

  return [...days.entries()].sort(([first], [second]) =>
    first.localeCompare(second),
  );
}

function EventRows({
  events,
}: {
  events: readonly CalendarEvent[];
}): ReactNode {
  return (
    <ul className="records">
      {events.map((event) => {
        const href = eventPath(event);

        const place = placeName(event.property, event.room);

        return (
          <li className="records__item" key={event.id}>
            <div className="records__row records__row--wrap">
              <div>
                <p className="records__title">{calendarSentence(event)}</p>
                <p className="records__text">{place}</p>
              </div>
              {href ? (
                <div className="records__actions">
                  <Link
                    aria-label={`${MESSAGES.calendarOpen}: ${place}`}
                    className="button"
                    href={href}
                  >
                    {MESSAGES.calendarOpen}
                  </Link>
                </div>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function CalendarOverview(): ReactNode {
  const { account } = useSession();

  const day = useDay();

  const now = today();

  const [month, setMonth] = useState(() => monthOf(now));

  const range = monthRange(month);

  const { retry, state } = useLoad(
    [account.id, month].join(SeparatorEnum.KEY),
    () => listCalendar(account.id, range),
  );

  const monthName = MONTH_NAME.format(new Date(`${month}${MIDDAY_SUFFIX}`));

  const days = state.status === 'ready' ? byDay(state.data) : null;

  return (
    <>
      <PageHeader
        description={MESSAGES.calendarDescription}
        title={MESSAGES.calendarTitle}
      />
      <Panel title={monthName}>
        <div className="form__actions">
          <button
            className="button"
            onClick={() => setMonth(shiftMonth(month, PREVIOUS_MONTH))}
            type="button"
          >
            {MESSAGES.calendarPrevious}
          </button>
          <button
            className="button"
            onClick={() => setMonth(shiftMonth(month, NEXT_MONTH))}
            type="button"
          >
            {MESSAGES.calendarNext}
          </button>
        </div>
        <p className="form__status" role="status">
          {`${MESSAGES.calendarShowing} ${monthName}.`}
        </p>
        {state.status === 'ready' ? null : (
          <LoadPending
            failure={NotificationLoadFailure}
            onRetry={retry}
            state={state}
          />
        )}
        {days?.length === 0 ? (
          <p className="notice">{MESSAGES.calendarEmpty}</p>
        ) : null}
      </Panel>
      {days?.map(([date, events]) => (
        <section className="panel" key={date}>
          <h2 className="calendar-day__title">
            {day(date)}
            {daysFrom(now, date) === TODAY ? (
              <span className="calendar-day__today">
                {` · ${MESSAGES.calendarToday}`}
              </span>
            ) : null}
          </h2>
          <EventRows events={events} />
        </section>
      ))}
    </>
  );
}
