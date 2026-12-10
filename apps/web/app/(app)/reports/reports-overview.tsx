'use client';

import { REPORT_YEAR_MINIMUM } from '@rent-hub/contracts';
import type {
  ExpenseReport,
  PortfolioReport,
  PortfolioReportProperty,
} from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import { useId, useState } from 'react';
import type { ReactNode } from 'react';

import { PageHeader, Panel, useSession } from '../../_components';
import {
  SeparatorEnum,
  getExpenseReport,
  getPaymentReport,
  getPortfolioReport,
} from '../../_lib';
import type { ApiResult } from '../../_lib';
import { today } from '../contracts';
import { CATEGORY_LABELS } from '../expenses';
import { money } from '../payments';
import { LoadPending, useLoad } from '../properties';

import { RentReport } from './rent-report';
import { ReportLoadFailure, counted, reportAccess } from './reports-shared';

// How many years the page offers: this year and the ones before it.
const YEARS_OFFERED = 3;

const YEAR_LENGTH = 4;

function offeredYears(current: number): number[] {
  return Array.from(
    { length: YEARS_OFFERED },
    (_, index) => current - index,
  ).filter((year) => year >= REPORT_YEAR_MINIMUM);
}

// Loads one report of the year and shows it once it has arrived.
function YearReport<Data>({
  load,
  show,
  year,
}: {
  load: (accountId: string, year: number) => Promise<ApiResult<Data>>;
  show: (data: Data) => ReactNode;
  year: number;
}): ReactNode {
  const { account } = useSession();

  const { retry, state } = useLoad(
    `${account.id}${SeparatorEnum.KEY}${year}`,
    () => load(account.id, year),
  );

  return state.status === 'ready' ? (
    show(state.data)
  ) : (
    <LoadPending failure={ReportLoadFailure} onRetry={retry} state={state} />
  );
}

function ExpenseSection({ report }: { report: ExpenseReport }): ReactNode {
  const spent = report.categories
    .filter((entry) => entry.total > 0)
    .sort((first, second) => second.total - first.total);

  const [most] = spent;

  return (
    <Panel title={`${MESSAGES.reportsExpensesTitle} ${report.year}`}>
      {most ? (
        <>
          <p className="next__headline">
            {`${MESSAGES.reportsExpensesSpent} ${money(report.total)}. ${MESSAGES.reportsExpensesMost} ${CATEGORY_LABELS[most.category]}.`}
          </p>
          <table className="table">
            <thead>
              <tr>
                <th scope="col">{MESSAGES.reportsColumnType}</th>
                <th scope="col">{MESSAGES.reportsColumnSpent}</th>
              </tr>
            </thead>
            <tbody>
              {spent.map((entry) => (
                <tr key={entry.category}>
                  <th scope="row">{CATEGORY_LABELS[entry.category]}</th>
                  <td>{money(entry.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : (
        <p className="notice">{MESSAGES.reportsExpensesEmpty}</p>
      )}
    </Panel>
  );
}

// One property in plain words: its rooms, its contracts, and what changes in the year.
function propertySentence(
  property: PortfolioReportProperty,
  year: number,
): string {
  const rooms =
    property.roomCount > 0
      ? `${counted(property.roomCount, MESSAGES.reportsPortfolioRoomsOne, MESSAGES.reportsPortfolioRoomsMany)}, `
      : '';

  const parts = [
    `${rooms}${counted(property.activeContracts, MESSAGES.reportsPortfolioActiveOne, MESSAGES.reportsPortfolioActiveMany)}.`,
  ];

  if (property.contractsStarting > 0) {
    parts.push(
      `${counted(property.contractsStarting, MESSAGES.reportsPortfolioStartingOne, MESSAGES.reportsPortfolioStartingMany)} ${year}.`,
    );
  }

  if (property.contractsEnding > 0) {
    parts.push(
      `${counted(property.contractsEnding, MESSAGES.reportsPortfolioEndingOne, MESSAGES.reportsPortfolioEndingMany)} ${year}.`,
    );
  }

  if (property.archived) parts.push(MESSAGES.reportsPortfolioArchived);

  return parts.join(' ');
}

function PortfolioSection({ report }: { report: PortfolioReport }): ReactNode {
  return (
    <Panel title={MESSAGES.reportsPortfolioTitle}>
      {report.properties.length === 0 ? (
        <p className="notice">{MESSAGES.reportsPortfolioEmpty}</p>
      ) : (
        <ul className="records">
          {report.properties.map((property) => (
            <li className="records__item" key={property.id}>
              <p className="records__title">{property.name}</p>
              <p className="records__text">
                {propertySentence(property, report.year)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function YearChoice({
  choose,
  year,
  years,
}: {
  choose: (year: number) => void;
  year: number;
  years: readonly number[];
}): ReactNode {
  const labelId = useId();

  return (
    <section className="panel">
      <h2 className="panel__title" id={labelId}>
        {MESSAGES.reportsYearQuestion}
      </h2>
      <div aria-labelledby={labelId} className="form__actions" role="group">
        {years.map((offered) => (
          <button
            aria-pressed={offered === year}
            className={offered === year ? 'button button--primary' : 'button'}
            key={offered}
            onClick={() => choose(offered)}
            type="button"
          >
            {offered}
          </button>
        ))}
      </div>
    </section>
  );
}

export function ReportsOverview(): ReactNode {
  const { account } = useSession();

  const current = Number(today().slice(0, YEAR_LENGTH));

  const [year, setYear] = useState(current);

  const allowed = reportAccess(account.access);

  const any = allowed.payments || allowed.expenses || allowed.portfolio;

  return (
    <>
      <PageHeader
        description={MESSAGES.reportsDescription}
        title={MESSAGES.navReports}
      />
      {any ? (
        <YearChoice
          choose={setYear}
          year={year}
          years={offeredYears(current)}
        />
      ) : (
        <p className="notice">{MESSAGES.reportsNoAccess}</p>
      )}
      {allowed.payments ? (
        <YearReport
          load={getPaymentReport}
          show={(report) => <RentReport report={report} />}
          year={year}
        />
      ) : null}
      {allowed.expenses ? (
        <YearReport
          load={getExpenseReport}
          show={(report) => <ExpenseSection report={report} />}
          year={year}
        />
      ) : null}
      {allowed.portfolio ? (
        <YearReport
          load={getPortfolioReport}
          show={(report) => <PortfolioSection report={report} />}
          year={year}
        />
      ) : null}
    </>
  );
}
