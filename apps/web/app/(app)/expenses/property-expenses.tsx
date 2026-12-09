'use client';

import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { AccessLevelEnum } from '@rent-hub/contracts';

import { Panel } from '../../_components/page-header';
import { useSession } from '../../_components/session';
import { NO_FILTERS, listExpenses } from '../../_lib/expenses-api';
import { useDay } from '../contracts/contracts-shared';
import { useLoad } from '../properties/portfolio-shared';

import {
  ExpenseLoadFailure,
  ExpenseRows,
  newExpensePath,
  totalsSentence,
} from './expenses-shared';

function List({
  canAdd,
  propertyId,
}: {
  canAdd: boolean;
  propertyId: string;
}): ReactNode {
  const { account } = useSession();

  const day = useDay();

  const { retry, state } = useLoad(propertyId, () =>
    listExpenses(account.id, { ...NO_FILTERS, propertyId }),
  );

  if (state.status === 'loading') {
    return <p role="status">{MESSAGES.loading}</p>;
  }

  if (state.status === 'failed') {
    return <ExpenseLoadFailure failure={state.failure} onRetry={retry} />;
  }

  const { expenses, totals } = state.data;

  const isEditor = account.access.expenses === AccessLevelEnum.EDITOR;

  return (
    <>
      {totals.count === 0 ? (
        <p className="notice">{MESSAGES.expenseRecordEmpty}</p>
      ) : (
        <>
          <p>{totalsSentence(totals)}</p>
          <ExpenseRows
            canChange={isEditor}
            day={day}
            expenses={expenses}
            properties={null}
          />
        </>
      )}
      {isEditor && canAdd ? (
        <div className="form__actions">
          <Link className="button" href={newExpensePath(propertyId)}>
            {MESSAGES.expenseAddHere}
          </Link>
        </div>
      ) : null}
    </>
  );
}

// Every expense of one property, shown on the property's own page. An archived property accepts no new expense.
export function PropertyExpenses({
  canAdd,
  propertyId,
}: {
  canAdd: boolean;
  propertyId: string;
}): ReactNode {
  const { account } = useSession();

  if (account.access.expenses === AccessLevelEnum.NO_ACCESS) return null;

  return (
    <Panel title={MESSAGES.areaExpenses}>
      <List canAdd={canAdd} propertyId={propertyId} />
    </Panel>
  );
}
