'use client';

import type { Maintenance, Property } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { AccessLevelEnum } from '@rent-hub/contracts';

import { PageHeader, Panel } from '../../_components/page-header';
import { useSession } from '../../_components/session';
import { createMaintenance } from '../../_lib/maintenance-api';
import { listProperties } from '../../_lib/portfolio-api';
import { today, useDay } from '../contracts/contracts-shared';
import { propertyName } from '../expenses/expenses-shared';
import { QuestionPanel, SelectField } from '../payments/rent-shared';
import { useLoad, usePropertyId } from '../properties/portfolio-shared';
import { PagePathEnum } from '../../_lib/paths';

import {
  BackToMaintenance,
  MaintenanceLoadFailure,
  WhatFields,
  WhenFields,
  fieldsOf,
  hasProblems,
  maintenanceFailure,
  statusSentence,
  timingProblems,
  titleProblems,
  viewMaintenancePath,
} from './maintenance-shared';
import type { AnswerProblems, Answers } from './maintenance-shared';

const PROPERTY_STEP = 1;

const WHAT_STEP = 2;

const WHEN_STEP = 3;

const STEP_COUNT = 3;

/**
 * Records a piece of work one question at a time: which property, what has to
 * be done, and when it was reported. Nothing is sent before the last step.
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
  const day = useDay();

  const router = useRouter();

  const [step, setStep] = useState(PROPERTY_STEP);

  const [propertyId, setPropertyId] = useState(firstPropertyId);

  const [answers, setAnswers] = useState<Answers>({
    description: '',
    estimate: '',
    plannedDate: '',
    reportedDate: today(),
    title: '',
  });

  const [problems, setProblems] = useState<AnswerProblems>({});

  const [error, setError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);

  const [saved, setSaved] = useState<Maintenance | null>(null);

  const change = (changes: Partial<Answers>): void => {
    setAnswers({ ...answers, ...changes });
  };

  const go = (next: number): void => {
    setError(null);
    setProblems({});
    setStep(next);
  };

  // Shows what is wrong with the answers of a step; true when there is something.
  const refuse = (found: AnswerProblems): boolean => {
    if (!hasProblems(found)) return false;

    setProblems(found);
    setError(MESSAGES.portfolioFieldsInvalid);

    return true;
  };

  const save = async (): Promise<void> => {
    if (refuse(timingProblems(answers))) return;

    setBusy(true);
    setError(null);
    setProblems({});

    const result = await createMaintenance(
      accountId,
      propertyId,
      fieldsOf(answers),
    );

    setBusy(false);

    if (result.ok) setSaved(result.data);
    else setError(maintenanceFailure(result));
  };

  if (saved) {
    return (
      <Panel title={MESSAGES.maintenanceSaved}>
        <p>
          <strong>{saved.title}</strong>.{' '}
          {propertyName(properties, saved.propertyId)}.{' '}
          {statusSentence(saved, day)}
        </p>
        <div className="form__actions">
          <Link
            className="button button--primary"
            href={viewMaintenancePath(saved.id)}
          >
            {MESSAGES.maintenanceSeeRecord}
          </Link>
          <Link className="button" href={PagePathEnum.MAINTENANCE}>
            {MESSAGES.maintenanceBackToList}
          </Link>
        </div>
      </Panel>
    );
  }

  if (step === PROPERTY_STEP) {
    return (
      <QuestionPanel
        busy={busy}
        error={error}
        onBack={() => router.push(PagePathEnum.MAINTENANCE)}
        onSubmit={() => go(WHAT_STEP)}
        step={PROPERTY_STEP}
        submitLabel={MESSAGES.contractContinue}
        title={MESSAGES.maintenanceStepProperty}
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

  if (step === WHAT_STEP) {
    return (
      <QuestionPanel
        backLabel={MESSAGES.contractBack}
        busy={busy}
        error={error}
        onBack={() => go(PROPERTY_STEP)}
        onSubmit={() => {
          if (!refuse(titleProblems(answers.title))) go(WHEN_STEP);
        }}
        step={WHAT_STEP}
        submitLabel={MESSAGES.contractContinue}
        title={MESSAGES.maintenanceStepWhat}
        total={STEP_COUNT}
      >
        <WhatFields answers={answers} onChange={change} problems={problems} />
      </QuestionPanel>
    );
  }

  return (
    <QuestionPanel
      backLabel={MESSAGES.contractBack}
      busy={busy}
      error={error}
      onBack={() => go(WHAT_STEP)}
      onSubmit={() => void save()}
      step={WHEN_STEP}
      submitLabel={MESSAGES.maintenanceAdd}
      title={MESSAGES.maintenanceStepDetails}
      total={STEP_COUNT}
    >
      <WhenFields answers={answers} onChange={change} problems={problems} />
      <p>
        {MESSAGES.expenseSummaryProperty}{' '}
        <strong>{propertyName(properties, propertyId)}</strong>
        <br />
        {MESSAGES.maintenanceSummaryTitle}{' '}
        <strong>{answers.title.trim()}</strong>
      </p>
    </QuestionPanel>
  );
}

function Loaded({ accountId }: { accountId: string }): ReactNode {
  const asked = usePropertyId();

  // An archived property accepts no new record, so only the active ones are offered.
  const { retry, state } = useLoad(accountId, () =>
    listProperties(accountId, false),
  );

  if (state.status === 'loading') {
    return <p role="status">{MESSAGES.loading}</p>;
  }

  if (state.status === 'failed') {
    return <MaintenanceLoadFailure failure={state.failure} onRetry={retry} />;
  }

  const [first] = state.data;

  if (!first) {
    return (
      <>
        <p className="notice">{MESSAGES.maintenanceNoProperties}</p>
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

export function MaintenanceSteps(): ReactNode {
  const { account } = useSession();

  const canRecord =
    account.access.maintenance === AccessLevelEnum.EDITOR &&
    account.access.properties !== AccessLevelEnum.NO_ACCESS;

  return (
    <>
      <PageHeader
        description={MESSAGES.expenseNewDescription}
        title={MESSAGES.maintenanceAdd}
      />
      {canRecord ? (
        <Loaded key={account.id} accountId={account.id} />
      ) : (
        <p className="notice">{MESSAGES.maintenanceNeedsProperties}</p>
      )}
      <BackToMaintenance />
    </>
  );
}
