'use client';

import { AccessLevelEnum, EXPENSE_CATEGORIES } from '@rent-hub/contracts';
import type { Expense, ExpenseTotals } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { PageHeader, Panel } from '../../_components/page-header';
import { useSession } from '../../_components/session';
import { categoryOf, listExpenses } from '../../_lib/expenses-api';
import type { ExpenseFilters } from '../../_lib/expenses-api';
import { today, useDay } from '../contracts/contracts-shared';
import { SelectField, money, monthName } from '../payments/rent-shared';
import { useLoad } from '../properties/portfolio-shared';
import { PagePathEnum } from '../../_lib/paths';

import {
  CATEGORY_LABELS,
  ExpenseLoadFailure,
  ExpenseRows,
  loadProperties,
  totalsSentence,
} from './expenses-shared';

// The value of a choice that leaves everything in.
const EVERYTHING = '';

// How many calendar years the period choice offers, counting the current one.
const PERIOD_YEARS = 5;

const YEAR_LENGTH = 4;

const MONTH_LENGTH = 7;

const YEAR_START = '-01-01';

const YEAR_END = '-12-31';

const KEY_SEPARATOR = ':';

interface MonthGroup {
  amount: number;
  expenses: Expense[];
  key: string;
  label: string;
}

function yearsFrom(currentYear: number): string[] {
  return Array.from({ length: PERIOD_YEARS }, (_, index) =>
    String(currentYear - index),
  );
}

// One group for each month of the expense date, in the order of the list: newest first.
function monthsOf(expenses: readonly Expense[]): MonthGroup[] {
  const groups = new Map<string, MonthGroup>();

  for (const expense of expenses) {
    const key = expense.expenseDate.slice(0, MONTH_LENGTH);

    const group = groups.get(key) ?? {
      amount: 0,
      expenses: [],
      key,
      label: monthName(expense.expenseDate),
    };

    group.amount += expense.amount;
    group.expenses.push(expense);
    groups.set(key, group);
  }

  return [...groups.values()];
}

function CategoryTotals({ totals }: { totals: ExpenseTotals }): ReactNode {
  const spent = EXPENSE_CATEGORIES.filter(
    (category) => totals.byCategory[category] > 0,
  );

  return (
    <dl className="preview">
      {spent.map((category) => (
        <div key={category}>
          <dt>{CATEGORY_LABELS[category]}</dt>
          <dd>{money(totals.byCategory[category])}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ExpensesOverview(): ReactNode {
  const { account } = useSession();

  const day = useDay();

  const currentYear = today().slice(0, YEAR_LENGTH);

  const [period, setPeriod] = useState(currentYear);

  const [propertyChoice, setPropertyChoice] = useState(EVERYTHING);

  const [categoryChoice, setCategoryChoice] = useState(EVERYTHING);

  const { state: propertyState } = useLoad(account.id, () =>
    loadProperties(account.id, account.access),
  );

  const properties = propertyState.status === 'ready' ? propertyState.data : [];

  // A property chosen in another account is not a choice in this one.
  const propertyId =
    properties.find((property) => property.id === propertyChoice)?.id ?? null;

  const filters: ExpenseFilters = {
    category: categoryOf(categoryChoice),
    from: period === EVERYTHING ? null : `${period}${YEAR_START}`,
    propertyId,
    to: period === EVERYTHING ? null : `${period}${YEAR_END}`,
  };

  const { retry, state } = useLoad(
    [account.id, period, propertyId, filters.category].join(KEY_SEPARATOR),
    () => listExpenses(account.id, filters),
  );

  const canChange = account.access.expenses === AccessLevelEnum.EDITOR;

  const seesProperties =
    account.access.properties !== AccessLevelEnum.NO_ACCESS;

  const list = state.status === 'ready' ? state.data : null;

  const isUnfiltered =
    period === EVERYTHING && propertyId === null && filters.category === null;

  return (
    <>
      <PageHeader
        description={MESSAGES.expenseListDescription}
        title={MESSAGES.areaExpenses}
      />
      {canChange && seesProperties ? (
        <section className="next">
          <h2 className="panel__title">{MESSAGES.expenseNextTitle}</h2>
          <p>{MESSAGES.expenseNextText}</p>
          <div className="form__actions">
            <Link
              className="button button--primary"
              href={PagePathEnum.NEW_EXPENSE}
            >
              {MESSAGES.expenseAdd}
            </Link>
          </div>
        </section>
      ) : null}
      <Panel title={MESSAGES.expenseFilterTitle}>
        <div className="form">
          <SelectField
            label={MESSAGES.expensePeriodLabel}
            onChange={setPeriod}
            value={period}
          >
            {yearsFrom(Number(currentYear)).map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
            <option value={EVERYTHING}>{MESSAGES.expenseAllPeriods}</option>
          </SelectField>
          {properties.length > 0 ? (
            <SelectField
              label={MESSAGES.expensePropertyLabel}
              onChange={setPropertyChoice}
              value={propertyId ?? EVERYTHING}
            >
              <option value={EVERYTHING}>
                {MESSAGES.expenseAllProperties}
              </option>
              {properties.map((property) => (
                <option key={property.id} value={property.id}>
                  {property.name}
                </option>
              ))}
            </SelectField>
          ) : null}
          <SelectField
            label={MESSAGES.expenseCategoryLabel}
            onChange={setCategoryChoice}
            value={categoryChoice}
          >
            <option value={EVERYTHING}>{MESSAGES.expenseAllCategories}</option>
            {EXPENSE_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {CATEGORY_LABELS[category]}
              </option>
            ))}
          </SelectField>
        </div>
      </Panel>
      <Panel title={MESSAGES.expenseListTitle}>
        {state.status === 'loading' ? (
          <p role="status">{MESSAGES.loading}</p>
        ) : null}
        {state.status === 'failed' ? (
          <ExpenseLoadFailure failure={state.failure} onRetry={retry} />
        ) : null}
        {list && list.totals.count === 0 ? (
          <p className="notice" role="status">
            {isUnfiltered
              ? MESSAGES.expenseEmpty
              : MESSAGES.expenseEmptyFiltered}
          </p>
        ) : null}
        {list && list.totals.count > 0 ? (
          <>
            <p role="status">{totalsSentence(list.totals)}</p>
            {filters.category === null ? (
              <CategoryTotals totals={list.totals} />
            ) : null}
            {monthsOf(list.expenses).map((group) => (
              <section className="group" key={group.key}>
                <h3 className="group__title">
                  {group.label}{' '}
                  <span className="group__kind">· {money(group.amount)}</span>
                </h3>
                <ExpenseRows
                  canChange={canChange}
                  day={day}
                  expenses={group.expenses}
                  properties={properties}
                />
              </section>
            ))}
          </>
        ) : null}
      </Panel>
    </>
  );
}
