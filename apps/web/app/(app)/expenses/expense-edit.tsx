'use client';

import { AreaEnum, EXPENSE_CATEGORIES } from '@rent-hub/contracts';
import type { Expense, Property } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';

import {
  DeletePanel,
  FormError,
  Panel,
  SaveActions,
  deleteRecord,
  useEditState,
} from '../../_components';
import type { ApiResult } from '../../_lib';
import {
  categoryOf,
  deleteExpense,
  getExpense,
  updateExpense,
} from '../../_lib';
import { fromCents, toCents } from '../contracts';
import { RecordDocuments } from '../documents';
import { SelectField } from '../payments';
import { RecordPage } from '../properties';
import type { RecordContentProps } from '../properties';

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
  data: editing,
  setData,
}: RecordContentProps<Editing>): ReactNode {
  const { expense, properties } = editing;

  const [category, setCategory] = useState(expense.category);

  const [amount, setAmount] = useState(fromCents(expense.amount));

  const [date, setDate] = useState(expense.expenseDate);

  const [description, setDescription] = useState(expense.description ?? '');

  const [problems, setProblems] = useState<DetailProblems>({});

  const state = useEditState();

  const {
    busy,
    confirming,
    deleted,
    error,
    message,
    setBusy,
    setError,
    setMessage,
  } = state;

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

    setData({ ...editing, expense: result.data });
    setMessage(MESSAGES.expenseChanged);
  };

  const remove = (): Promise<void> =>
    deleteRecord(
      state,
      () => deleteExpense(accountId, expense.id),
      expenseFailure,
    );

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
          <SaveActions busy={busy} />
        </form>
      </Panel>
      <RecordDocuments
        record={{ recordId: expense.id, recordType: 'expense' }}
      />
      <DeletePanel
        confirmDescription={MESSAGES.expenseDeleteConfirm}
        description={MESSAGES.expenseDeleteDescription}
        label={MESSAGES.expenseDelete}
        onConfirm={() => void remove()}
        state={state}
      />
    </>
  );
}

export function ExpenseEdit(): ReactNode {
  return (
    <RecordPage
      back={<BackToExpenses />}
      content={Form}
      description={MESSAGES.expenseChangeDescription}
      editorOf={AreaEnum.EXPENSES}
      failure={ExpenseLoadFailure}
      load={(expenseId, account) =>
        loadEditing(account.id, expenseId, account.access)
      }
      title={MESSAGES.expenseChangeTitle}
    />
  );
}
