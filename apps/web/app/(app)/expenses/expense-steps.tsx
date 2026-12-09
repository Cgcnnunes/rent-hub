'use client';

import { AccessLevelEnum, EXPENSE_CATEGORIES } from '@rent-hub/contracts';
import type { Expense, ExpenseCategory, Property } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { PageHeader, Panel } from '../../_components/page-header';
import { useSession } from '../../_components/session';
import { createExpense } from '../../_lib/expenses-api';
import { listProperties } from '../../_lib/portfolio-api';
import { toCents, today, useDay } from '../contracts/contracts-shared';
import { newDocumentPath } from '../documents/documents-shared';
import {
  QuestionPanel,
  RadioChoice,
  SelectField,
  useRequestKey,
} from '../payments/rent-shared';
import { useLoad, usePropertyId } from '../properties/portfolio-shared';
import { PagePathEnum } from '../../_lib/paths';

import {
  BackToExpenses,
  CATEGORY_LABELS,
  DetailFields,
  ExpenseLoadFailure,
  detailProblems,
  expenseFailure,
  expenseTitle,
  hasProblems,
  propertyName,
} from './expenses-shared';
import type { DetailProblems } from './expenses-shared';

const PROPERTY_STEP = 1;

const CATEGORY_STEP = 2;

const DETAILS_STEP = 3;

const STEP_COUNT = 3;

const [FIRST_CATEGORY] = EXPENSE_CATEGORIES;

/**
 * Records an expense one question at a time: which property, what kind of
 * expense, and how much and when. Nothing is sent before the last step.
 */
function Steps({
  accountId,
  firstPropertyId,
  properties,
}: {
  accountId: string;
  firstPropertyId: string;
  properties: readonly Property[];
}): ReactNode {
  const { account } = useSession();

  const day = useDay();

  const router = useRouter();

  const requestKey = useRequestKey();

  const [step, setStep] = useState(PROPERTY_STEP);

  const [propertyId, setPropertyId] = useState(firstPropertyId);

  const [category, setCategory] = useState<ExpenseCategory>(FIRST_CATEGORY);

  const [amount, setAmount] = useState('');

  const [date, setDate] = useState(today());

  const [description, setDescription] = useState('');

  const [problems, setProblems] = useState<DetailProblems>({});

  const [error, setError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);

  const [saved, setSaved] = useState<Expense | null>(null);

  const go = (next: number): void => {
    setError(null);
    setProblems({});
    setStep(next);
  };

  const save = async (): Promise<void> => {
    const found = detailProblems(amount, date);

    if (hasProblems(found)) {
      setProblems(found);
      setError(MESSAGES.portfolioFieldsInvalid);

      return;
    }

    const fields = {
      amount: toCents(amount),
      category,
      description: description.trim() === '' ? null : description.trim(),
      expenseDate: date,
    };

    setBusy(true);
    setError(null);
    setProblems({});

    const result = await createExpense(
      accountId,
      propertyId,
      fields,
      requestKey({ fields, propertyId }),
    );

    setBusy(false);

    if (result.ok) setSaved(result.data);
    else setError(expenseFailure(result));
  };

  if (saved) {
    return (
      <Panel title={MESSAGES.expenseSaved}>
        <p>
          <strong>{expenseTitle(saved)}</strong>.{' '}
          {propertyName(properties, saved.propertyId)}. {day(saved.expenseDate)}
          .
        </p>
        <div className="form__actions">
          <Link className="button button--primary" href={PagePathEnum.EXPENSES}>
            {MESSAGES.expenseBackToList}
          </Link>
          {account.access.documents === AccessLevelEnum.EDITOR ? (
            <Link
              className="button"
              href={newDocumentPath({
                recordId: saved.id,
                recordType: 'expense',
              })}
            >
              {MESSAGES.expenseSaveDocument}
            </Link>
          ) : null}
        </div>
      </Panel>
    );
  }

  if (step === PROPERTY_STEP) {
    return (
      <QuestionPanel
        busy={busy}
        error={error}
        onBack={() => router.push(PagePathEnum.EXPENSES)}
        onSubmit={() => go(CATEGORY_STEP)}
        step={PROPERTY_STEP}
        submitLabel={MESSAGES.contractContinue}
        title={MESSAGES.expenseStepProperty}
        total={STEP_COUNT}
      >
        <SelectField
          label={MESSAGES.expensePropertyLabel}
          onChange={setPropertyId}
          value={propertyId}
        >
          {properties.map((property) => (
            <option key={property.id} value={property.id}>
              {property.name}
            </option>
          ))}
        </SelectField>
      </QuestionPanel>
    );
  }

  if (step === CATEGORY_STEP) {
    return (
      <QuestionPanel
        backLabel={MESSAGES.contractBack}
        busy={busy}
        error={error}
        onBack={() => go(PROPERTY_STEP)}
        onSubmit={() => go(DETAILS_STEP)}
        step={CATEGORY_STEP}
        submitLabel={MESSAGES.contractContinue}
        title={MESSAGES.expenseStepCategory}
        total={STEP_COUNT}
      >
        <RadioChoice
          legend={MESSAGES.expenseCategoryLabel}
          onChange={setCategory}
          options={EXPENSE_CATEGORIES.map((value) => ({
            label: CATEGORY_LABELS[value],
            value,
          }))}
          value={category}
        />
      </QuestionPanel>
    );
  }

  return (
    <QuestionPanel
      backLabel={MESSAGES.contractBack}
      busy={busy}
      error={error}
      onBack={() => go(CATEGORY_STEP)}
      onSubmit={() => void save()}
      step={DETAILS_STEP}
      submitLabel={MESSAGES.expenseAdd}
      title={MESSAGES.expenseStepDetails}
      total={STEP_COUNT}
    >
      <DetailFields
        amount={amount}
        date={date}
        description={description}
        onAmount={setAmount}
        onDate={setDate}
        onDescription={setDescription}
        problems={problems}
      />
      <p>
        {MESSAGES.expenseSummaryProperty}{' '}
        <strong>{propertyName(properties, propertyId)}</strong>
        <br />
        {MESSAGES.expenseSummaryCategory}{' '}
        <strong>{CATEGORY_LABELS[category]}</strong>
      </p>
    </QuestionPanel>
  );
}

function Loaded({ accountId }: { accountId: string }): ReactNode {
  const asked = usePropertyId();

  // An archived property accepts no new expense, so only the active ones are offered.
  const { retry, state } = useLoad(accountId, () =>
    listProperties(accountId, false),
  );

  if (state.status === 'loading') {
    return <p role="status">{MESSAGES.loading}</p>;
  }

  if (state.status === 'failed') {
    return <ExpenseLoadFailure failure={state.failure} onRetry={retry} />;
  }

  const [first] = state.data;

  if (!first) {
    return (
      <>
        <p className="notice">{MESSAGES.expenseNoProperties}</p>
        <div className="form__actions">
          <Link className="button" href={PagePathEnum.NEW_PROPERTY}>
            {MESSAGES.portfolioAddProperty}
          </Link>
        </div>
      </>
    );
  }

  // A property named in the address is used only when it is one the person can choose.
  const preset = state.data.find((property) => property.id === asked);

  return (
    <Steps
      accountId={accountId}
      firstPropertyId={(preset ?? first).id}
      properties={state.data}
    />
  );
}

export function ExpenseSteps(): ReactNode {
  const { account } = useSession();

  const canRecord =
    account.access.expenses === AccessLevelEnum.EDITOR &&
    account.access.properties !== AccessLevelEnum.NO_ACCESS;

  return (
    <>
      <PageHeader
        description={MESSAGES.expenseNewDescription}
        title={MESSAGES.expenseAdd}
      />
      {canRecord ? (
        <Loaded key={account.id} accountId={account.id} />
      ) : (
        <p className="notice">{MESSAGES.expenseNeedsProperties}</p>
      )}
      <BackToExpenses />
    </>
  );
}
