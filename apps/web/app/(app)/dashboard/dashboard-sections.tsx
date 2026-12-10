'use client';

import type {
  CalendarEvent,
  DashboardMaintenance,
  DashboardProperty,
  ForecastEntry,
  OverdueRentEntry,
  RentForecast,
} from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { Panel } from '../../_components';
import { PagePathEnum, SeparatorEnum, isSingular } from '../../_lib';
import { calendarSentence } from '../calendar';
import { STATUS_LABELS, viewMaintenancePath } from '../maintenance';
import { placeName } from '../notifications';
import { money, viewRentPath } from '../payments';
import { monthName } from '../reports';

const YEAR_MONTH_LENGTH = 7;

function OpenLink({
  href,
  label,
  place,
}: {
  href: string;
  label: string;
  place: string;
}): ReactNode {
  return (
    <Link aria-label={`${label}: ${place}`} className="button" href={href}>
      {label}
    </Link>
  );
}

function Row({
  action,
  text,
  title,
}: {
  action?: ReactNode;
  text?: string;
  title: string;
}): ReactNode {
  return (
    <li className="records__item">
      <div className="records__row records__row--wrap">
        <div>
          <p className="records__title">{title}</p>
          {text ? <p className="records__text">{text}</p> : null}
        </div>
        {action ? <div className="records__actions">{action}</div> : null}
      </div>
    </li>
  );
}

function renewalSentence(property: DashboardProperty): string {
  const noun = isSingular(property.renewalsPending)
    ? MESSAGES.dashboardRenewalOne
    : MESSAGES.dashboardRenewalMany;

  return `${property.name} ${MESSAGES.dashboardRenewalHas} ${property.renewalsPending} ${noun}`;
}

// Overdue rent and undecided renewals, the things to deal with first.
export function Attention({
  overdue,
  properties,
}: {
  overdue: readonly OverdueRentEntry[];
  properties: readonly DashboardProperty[];
}): ReactNode {
  const renewals = properties.filter(
    (property) => property.renewalsPending > 0,
  );

  if (overdue.length === 0 && renewals.length === 0) {
    return (
      <p className="notice" role="status">
        {MESSAGES.dashboardNothingUrgent}
      </p>
    );
  }

  return (
    <section className="next">
      <h2 className="panel__title">{MESSAGES.dashboardAttentionTitle}</h2>
      <ul className="records">
        {overdue.map((entry) => {
          const place = placeName(entry.property, entry.room);

          return (
            <Row
              action={
                <OpenLink
                  href={viewRentPath(entry.contractId)}
                  label={MESSAGES.notificationsOpenRent}
                  place={place}
                />
              }
              key={entry.expectedRentId}
              title={`${MESSAGES.notificationsOverdueStart} ${place} ${MESSAGES.notificationsOverdueEnd} ${MESSAGES.notificationsOverdueOwed} ${money(entry.remainingAmount)}.`}
            />
          );
        })}
        {renewals.map((property) => (
          <Row
            action={
              <OpenLink
                href={PagePathEnum.CONTRACTS}
                label={MESSAGES.dashboardOpenContracts}
                place={property.name}
              />
            }
            key={property.id}
            title={renewalSentence(property)}
          />
        ))}
      </ul>
    </section>
  );
}

interface MonthTotal {
  amount: number;
  estimated: boolean;
  month: string;
  recorded: boolean;
}

function byMonth(entries: readonly ForecastEntry[]): MonthTotal[] {
  const months = new Map<string, MonthTotal>();

  for (const entry of entries) {
    const month = entry.dueDate.slice(0, YEAR_MONTH_LENGTH);

    const total = months.get(month) ?? {
      amount: 0,
      estimated: false,
      month,
      recorded: false,
    };

    months.set(month, {
      amount: total.amount + entry.amount,
      estimated: total.estimated || entry.estimated,
      month,
      recorded: total.recorded || !entry.estimated,
    });
  }

  return [...months.values()];
}

function sourceOf(total: MonthTotal): string {
  if (total.estimated && total.recorded) return MESSAGES.dashboardSourceBoth;

  return total.estimated
    ? MESSAGES.dashboardSourceEstimated
    : MESSAGES.dashboardSourceRecorded;
}

// The next 90 days of rent, labelled as a prediction.
export function Forecast({
  day,
  forecast,
}: {
  day: (date: string) => string;
  forecast: RentForecast;
}): ReactNode {
  return (
    <Panel title={MESSAGES.dashboardForecastTitle}>
      <p className="notice">{MESSAGES.dashboardForecastLabel}</p>
      {forecast.entries.length === 0 ? (
        <p>{MESSAGES.dashboardForecastEmpty}</p>
      ) : (
        <>
          <p className="next__headline">
            {`${MESSAGES.dashboardForecastUntil} ${day(forecast.to)} ${MESSAGES.dashboardForecastExpect} ${money(forecast.total)}: ${money(forecast.recordedTotal)} ${MESSAGES.dashboardForecastRecorded} ${MESSAGES.dashboardForecastAnd} ${money(forecast.estimatedTotal)} ${MESSAGES.dashboardForecastEstimated}.`}
          </p>
          <table className="table">
            <thead>
              <tr>
                <th scope="col">{MESSAGES.reportsColumnMonth}</th>
                <th scope="col">{MESSAGES.dashboardColumnAmount}</th>
                <th scope="col">{MESSAGES.dashboardColumnSource}</th>
              </tr>
            </thead>
            <tbody>
              {byMonth(forecast.entries).map((total) => (
                <tr key={total.month}>
                  <th scope="row">{monthName(total.month)}</th>
                  <td>{money(total.amount)}</td>
                  <td>{sourceOf(total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {forecast.incomplete ? (
        <p className="notice notice--danger">
          {MESSAGES.dashboardForecastIncomplete}
        </p>
      ) : null}
      {forecast.unscheduled.length > 0 ? (
        <ul className="records">
          {forecast.unscheduled.map((entry) => {
            const place = placeName(entry.property, entry.room);

            return (
              <Row
                action={
                  <OpenLink
                    href={viewRentPath(entry.contractId)}
                    label={MESSAGES.dashboardOpenSchedule}
                    place={place}
                  />
                }
                key={entry.contractId}
                title={`${MESSAGES.dashboardForecastNoScheduleStart} ${place}: ${MESSAGES.dashboardForecastNoScheduleEnd}`}
              />
            );
          })}
        </ul>
      ) : null}
    </Panel>
  );
}

function occupancySentence(property: DashboardProperty): string {
  if (property.wholeRented) return MESSAGES.dashboardWhole;

  if (property.roomCount > 0) {
    return `${property.roomsRented} ${MESSAGES.dashboardRoomsOf} ${property.roomCount} ${MESSAGES.dashboardRoomsRented}`;
  }

  return MESSAGES.dashboardFree;
}

// What is rented today in each property.
export function Properties({
  properties,
}: {
  properties: readonly DashboardProperty[];
}): ReactNode {
  return (
    <Panel title={MESSAGES.dashboardPropertiesTitle}>
      {properties.length === 0 ? (
        <p className="notice">{MESSAGES.dashboardPropertiesEmpty}</p>
      ) : (
        <ul className="records">
          {properties.map((property) => (
            <Row
              action={
                property.renewalsPending > 0 ? (
                  <span className="badge">{MESSAGES.dashboardRenewalTag}</span>
                ) : undefined
              }
              key={property.id}
              text={occupancySentence(property)}
              title={property.name}
            />
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function Dates({
  dates,
  day,
}: {
  dates: readonly CalendarEvent[];
  day: (date: string) => string;
}): ReactNode {
  return (
    <Panel title={MESSAGES.dashboardDatesTitle}>
      {dates.length === 0 ? (
        <p>{MESSAGES.dashboardDatesEmpty}</p>
      ) : (
        <ul className="records">
          {dates.map((event) => (
            <Row
              key={event.id}
              text={placeName(event.property, event.room)}
              title={`${day(event.date)}${SeparatorEnum.LABEL}${calendarSentence(event)}`}
            />
          ))}
        </ul>
      )}
    </Panel>
  );
}

function plannedText(
  work: DashboardMaintenance,
  day: (date: string) => string,
): string {
  const when = work.plannedDate
    ? `${MESSAGES.dashboardWorkPlanned} ${day(work.plannedDate)}`
    : MESSAGES.dashboardWorkUnplanned;

  return `${STATUS_LABELS[work.status]}, ${when}.`;
}

export function Work({
  day,
  work,
}: {
  day: (date: string) => string;
  work: readonly DashboardMaintenance[];
}): ReactNode {
  return (
    <Panel title={MESSAGES.dashboardWorkTitle}>
      {work.length === 0 ? (
        <p>{MESSAGES.dashboardWorkEmpty}</p>
      ) : (
        <ul className="records">
          {work.map((entry) => {
            const title = `${entry.title}${SeparatorEnum.LABEL}${placeName(entry.property, null)}`;

            return (
              <Row
                action={
                  <OpenLink
                    href={viewMaintenancePath(entry.id)}
                    label={MESSAGES.calendarOpen}
                    place={title}
                  />
                }
                key={entry.id}
                text={plannedText(entry, day)}
                title={title}
              />
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
