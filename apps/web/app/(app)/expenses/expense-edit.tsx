'use client';

import { AccessLevelEnum, EXPENSE_CATEGORIES } from '@rent-hub/contracts';
import type { Expense, Property } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';

import { ConfirmDialog } from '../../_components/confirm-dialog';
import { FormError } from '../../_components/fields';
import { PageHeader, Panel } from '../../_components/page-header';
import { useSession } from '../../_components/session';
import type { ApiResult } from '../../_lib/api';
import {
  categoryOf,
  deleteExpense,
  getExpense,
  updateExpense,
} from '../../_lib/expenses-api';
import { fromCents, toCents } from '../contracts/contracts-shared';
import { RecordDocuments } from '../documents/record-documents';
import { SelectField } from '../payments/rent-shared';
import { useLoad, useRecordId } from '../properties/portfolio-shared';

import {
  BackToExpenses,
  CATEGORY_LABELS,
  DetailFields,
  ExpenseLoadFailure,
  detailProblems,
  expenseFailure,
  hasProblems,
  loadProperties,
  propertyName,
} from './expenses-shared';
import type { DetailProblems } from './expenses-shared';

interface Editing {
  expense: Expense;
  properties: Property[];
}

async function loadEditing(
  accountId: string,
  expenseId: string,
  access: Parameters<typeof loadProperties>[1],
): Promise<ApiResult<Editing>> {
  const [expense, properties] = await Promise.all([
    getExpense(accountId, expenseId),
    loadProperties(accountId, access),
  ]);

  if (!expense.ok) return expense;

  if (!properties.ok) return properties;

  return {
    data: { expense: expense.data, properties: properties.data },
    ok: true,
  };
}

function Form({
  accountId,
  editing,
  onSaved,
}: {
  accountId: string;
  editing: Editing;
  onSaved: (expense: Expense) => void;
}): ReactNode {
  const { expense, properties } = editing;

  const [category, setCategory] = useState(expense.category);

  const [amount, setAmount] = useState(fromCents(expense.amount));

  const [date, setDate] = useState(expense.expenseDate);

  const [description, setDescription] = useState(expense.description ?? '');

  const [problems, setProblems] = useState<DetailProblems>({});

  const [error, setError] = useState<string | null>(null);

  const [message, setMessage] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);

  const [confirming, setConfirming] = useState(false);

  const [deleted, setDeleted] = useState(false);

  const save = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setMessage(null);

    const found = detailProblems(amount, date);

    setProblems(found);

    if (hasProblems(found)) {
      setError(MESSAGES.portfolioFieldsInvalid);

      return;
    }

    setBusy(true);
    setError(null);

    const result = await updateExpense(accountId, expense.id, {
      amount: toCents(amount),
      category,
      description: description.trim() === '' ? null : description.trim(),
      expenseDate: date,
    });

    setBusy(false);

    if (!result.ok) {
      setError(expenseFailure(result));

      return;
    }

    onSaved(result.data);
    setMessage(MESSAGES.expenseChanged);
  };

  const remove = async (): Promise<void> => {
    setBusy(true);
    setError(null);

    const result = await deleteExpense(accountId, expense.id);

    setBusy(false);

    if (!result.ok) {
      setError(expenseFailure(result));

      return;
    }

    setConfirming(false);
    setDeleted(true);
  };

  if (deleted) {
    return (
      <p className="form__status" role="status">
        {MESSAGES.expenseDeleted}
      </p>
    );
  }

  return (
    <>
      <p className="form__status" role="status">
        {message}
      </p>
      <Panel
        description={MESSAGES.expenseMoveHelp}
        title={propertyName(properties, expense.propertyId)}
      >
        <form
          className="form"
          noValidate
          onSubmit={(event) => void save(event)}
        >
          <FormError message={confirming ? null : error} />
          <SelectField
            label={MESSAGES.expenseCategoryLabel}
            onChange={(value) => setCategory(categoryOf(value) ?? category)}
            value={category}
          >
            {EXPENSE_CATEGORIES.map((value) => (
              <option key={value} value={value}>
                {CATEGORY_LABELS[value]}
              </option>
            ))}
          </SelectField>
          <DetailFields
            amount={amount}
            date={date}
            description={description}
            onAmount={setAmount}
            onDate={setDate}
            onDescription={setDescription}
            problems={problems}
          />
          <div className="form__actions">
            <button
              className="button button--primary"
              disabled={busy}
              type="submit"
            >
              {MESSAGES.save}
            </button>
          </div>
        </form>
      </Panel>
      <RecordDocuments
        record={{ recordId: expense.id, recordType: 'expense' }}
      />
      <Panel
        description={MESSAGES.expenseDeleteDescription}
        title={MESSAGES.expenseDelete}
      >
        <div className="form__actions">
          <button
            className="button button--danger"
            disabled={busy}
            onClick={() => {
              setError(null);
              setMessage(null);
              setConfirming(true);
            }}
            type="button"
          >
            {MESSAGES.expenseDelete}
          </button>
        </div>
      </Panel>
      <ConfirmDialog
        busy={busy}
        confirmLabel={MESSAGES.expenseDelete}
        description={MESSAGES.expenseDeleteConfirm}
        error={confirming ? error : null}
        onCancel={() => {
          setError(null);
          setConfirming(false);
        }}
        onConfirm={() => void remove()}
        open={confirming}
        title={MESSAGES.expenseDelete}
      />
    </>
  );
}

function Loaded({ expenseId }: { expenseId: string }): ReactNode {
  const { account } = useSession();

  const { retry, setData, state } = useLoad(expenseId, () =>
    loadEditing(account.id, expenseId, account.access),
  );

  if (state.status === 'loading') {
    return <p role="status">{MESSAGES.loading}</p>;
  }

  if (state.status === 'failed') {
    return <ExpenseLoadFailure failure={state.failure} onRetry={retry} />;
  }

  if (account.access.expenses !== AccessLevelEnum.EDITOR) {
    return <p className="notice">{MESSAGES.portfolioErrorForbidden}</p>;
  }

  return (
    <Form
      accountId={account.id}
      editing={state.data}
      onSaved={(expense) => setData({ ...state.data, expense })}
    />
  );
}

export function ExpenseEdit(): ReactNode {
  const expenseId = useRecordId();

  return (
    <>
      <PageHeader
        description={MESSAGES.expenseChangeDescription}
        title={MESSAGES.expenseChangeTitle}
      />
      {expenseId ? (
        <Loaded key={expenseId} expenseId={expenseId} />
      ) : (
        <p className="notice">{MESSAGES.portfolioMissingRecord}</p>
      )}
      <BackToExpenses />
    </>
  );
}
