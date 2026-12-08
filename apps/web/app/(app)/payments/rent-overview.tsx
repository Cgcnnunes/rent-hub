'use client';

import type { RentOverviewEntry } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { PageHeader, Panel } from '../../_components/page-header';
import { useSession } from '../../_components/session';
import { getRentOverview } from '../../_lib/rent-api';
import { useLoad } from '../properties/portfolio-shared';

import {
  RentLoadFailure,
  money,
  rentSignerNames,
  rentSpaceName,
  viewRentPath,
} from './rent-shared';

function total(
  entries: readonly RentOverviewEntry[],
  amountOf: (entry: RentOverviewEntry) => number,
): number {
  return entries.reduce((sum, entry) => sum + amountOf(entry), 0);
}

// Contracts with rent in arrears come first, the largest amount at the top.
function byOverdue(
  first: RentOverviewEntry,
  second: RentOverviewEntry,
): number {
  return second.summary.overdueAmount - first.summary.overdueAmount;
}

function Rows({ entries }: { entries: RentOverviewEntry[] }): ReactNode {
  return (
    <table className="table">
      <thead>
        <tr>
          <th scope="col">{MESSAGES.contractColumnSpace}</th>
          <th className="table__wide" scope="col">
            {MESSAGES.contractColumnTenants}
          </th>
          <th scope="col">{MESSAGES.rentColumnOverdue}</th>
          <th className="table__wide" scope="col">
            {MESSAGES.rentColumnOutstanding}
          </th>
        </tr>
      </thead>
      <tbody>
        {[...entries].sort(byOverdue).map(({ contract, summary }) => (
          <tr key={contract.id}>
            <th scope="row">
              <Link className="link" href={viewRentPath(contract.id)}>
                {rentSpaceName(contract)}
              </Link>
            </th>
            <td className="table__wide">{rentSignerNames(contract)}</td>
            <td>
              {summary.overdueAmount > 0 ? (
                <span className="badge badge--danger">
                  {money(summary.overdueAmount)}
                </span>
              ) : (
                MESSAGES.rentNothingOverdue
              )}
            </td>
            <td className="table__wide">{money(summary.outstandingAmount)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function RentOverview(): ReactNode {
  const { account } = useSession();

  const { retry, state } = useLoad(account.id, () =>
    getRentOverview(account.id),
  );

  const entries = state.status === 'ready' ? state.data : [];

  const overdue = total(entries, (entry) => entry.summary.overdueAmount);

  return (
    <>
      <PageHeader
        description={MESSAGES.rentListDescription}
        title={MESSAGES.areaPayments}
      />
      {entries.length > 0 ? (
        <section className="next">
          <h2 className="panel__title">
            {overdue > 0
              ? MESSAGES.rentNextLateTitle
              : MESSAGES.rentOverviewNoLateTitle}
          </h2>
          <p>
            {overdue > 0
              ? `${MESSAGES.rentOverviewLateText} ${money(overdue)}. ${MESSAGES.rentOverviewLateHelp}`
              : MESSAGES.rentOverviewNoLateText}
          </p>
        </section>
      ) : null}
      <Panel title={MESSAGES.rentListTitle}>
        {state.status === 'loading' ? (
          <p role="status">{MESSAGES.loading}</p>
        ) : null}
        {state.status === 'failed' ? (
          <RentLoadFailure failure={state.failure} onRetry={retry} />
        ) : null}
        {state.status === 'ready' && entries.length === 0 ? (
          <p className="notice">{MESSAGES.rentListEmpty}</p>
        ) : null}
        {entries.length > 0 ? <Rows entries={entries} /> : null}
      </Panel>
    </>
  );
}
