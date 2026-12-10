'use client';

import type {
  OverdueRentEntry,
  PaymentReport,
  RentGap,
} from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { Panel } from '../../_components';
import { useDay } from '../contracts';
import { placeName } from '../notifications';
import { money, viewRentPath } from '../payments';

import { monthName } from './reports-shared';

function RentLink({
  contractId,
  place,
}: {
  contractId: string;
  place: string;
}): ReactNode {
  return (
    <Link
      aria-label={`${MESSAGES.notificationsOpenRent}: ${place}`}
      className="button"
      href={viewRentPath(contractId)}
    >
      {MESSAGES.notificationsOpenRent}
    </Link>
  );
}

function OverdueRow({ entry }: { entry: OverdueRentEntry }): ReactNode {
  const day = useDay();

  const place = placeName(entry.property, entry.room);

  return (
    <li className="records__item">
      <div className="records__row records__row--wrap">
        <p className="records__text">
          {`${place}: ${money(entry.remainingAmount)}, ${MESSAGES.reportsOverdueDue} ${day(entry.dueDate)}.`}
        </p>
        <RentLink contractId={entry.contractId} place={place} />
      </div>
    </li>
  );
}

function GapRow({ gap }: { gap: RentGap }): ReactNode {
  const day = useDay();

  const place = placeName(gap.property, gap.room);

  return (
    <li className="records__item">
      <div className="records__row records__row--wrap">
        <p className="records__text">
          {`${MESSAGES.reportsGapStart} ${place}, ${MESSAGES.reportsGapFrom} ${day(gap.startDate)} ${MESSAGES.reportsGapTo} ${day(gap.endDate)}. ${MESSAGES.reportsGapEnd}`}
        </p>
        <RentLink contractId={gap.contractId} place={place} />
      </div>
    </li>
  );
}

// Overdue rent today and rent that was never recorded, before any figure.
function Attention({ report }: { report: PaymentReport }): ReactNode {
  if (report.overdue.length === 0 && report.gaps.length === 0) {
    return (
      <p className="notice" role="status">
        {MESSAGES.reportsAllClear}
      </p>
    );
  }

  return (
    <section className="next">
      <h2 className="panel__title">{MESSAGES.reportsAttentionTitle}</h2>
      {report.overdue.length > 0 ? (
        <p className="next__headline">
          {`${MESSAGES.reportsOverdueStart} ${money(report.overdueTotal)} ${MESSAGES.reportsOverdueEnd}`}
        </p>
      ) : null}
      <ul className="records">
        {report.overdue.map((entry) => (
          <OverdueRow entry={entry} key={entry.expectedRentId} />
        ))}
        {report.gaps.map((gap) => (
          <GapRow gap={gap} key={`${gap.contractId}${gap.startDate}`} />
        ))}
      </ul>
    </section>
  );
}

function rentSentence({ totals }: PaymentReport): string {
  const due = `${MESSAGES.reportsRentDue} ${money(totals.netRentDue)} ${MESSAGES.reportsRentDueEnd}`;

  const reductions =
    totals.reductions > 0
      ? `, ${MESSAGES.reportsRentReductions} ${money(totals.reductions)} ${MESSAGES.reportsRentReductionsEnd}`
      : '';

  return `${due}${reductions}. ${MESSAGES.reportsReceived} ${money(totals.received)}.`;
}

function RentTable({ report }: { report: PaymentReport }): ReactNode {
  return (
    <table className="table">
      <thead>
        <tr>
          <th scope="col">{MESSAGES.reportsColumnMonth}</th>
          <th scope="col">{MESSAGES.reportsColumnDue}</th>
          <th scope="col">{MESSAGES.reportsColumnReceived}</th>
        </tr>
      </thead>
      <tbody>
        {report.months.map((month) => (
          <tr key={month.month}>
            <th scope="row">{monthName(month.month)}</th>
            <td>{money(month.netRentDue)}</td>
            <td>{money(month.received)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">{MESSAGES.reportsTotal}</th>
          <td>{money(report.totals.netRentDue)}</td>
          <td>{money(report.totals.received)}</td>
        </tr>
      </tfoot>
    </table>
  );
}

// What needs attention first, then the rent of the year month by month.
export function RentReport({ report }: { report: PaymentReport }): ReactNode {
  return (
    <>
      <Attention report={report} />
      <Panel title={`${MESSAGES.reportsRentTitle} ${report.year}`}>
        <p className="next__headline">{rentSentence(report)}</p>
        <RentTable report={report} />
        <p className="panel__description">{MESSAGES.reportsDueNote}</p>
      </Panel>
    </>
  );
}
