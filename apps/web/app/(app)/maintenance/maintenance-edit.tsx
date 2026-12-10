'use client';

import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { AreaEnum, MaintenanceStatusEnum } from '@rent-hub/contracts';

import {
  DeletePanel,
  FormError,
  Panel,
  SaveActions,
  deleteRecord,
  useEditState,
} from '../../_components';
import { deleteMaintenance, updateMaintenance } from '../../_lib';
import { DateField, fromCents } from '../contracts';
import { propertyName } from '../expenses';

import {
  BackToMaintenance,
  MaintenanceLoadFailure,
  WhatFields,
  WhenFields,
  fieldsOf,
  hasProblems,
  maintenanceFailure,
  timingProblems,
  titleProblems,
  viewMaintenancePath,
} from './maintenance-shared';
import type { AnswerProblems, Answers } from './maintenance-shared';
import { RecordPage } from '../properties';
import type { RecordContentProps } from '../properties';
import { loadWithProperties } from './maintenance-load';
import type { RecordWithProperties } from './maintenance-load';

// What is wrong with the completion date of a completed record; null when it can be sent.
function completionProblem(date: string, reportedDate: string): string | null {
  if (date === '') return MESSAGES.rentDateRequired;

  return date < reportedDate ? MESSAGES.maintenanceDateEarly : null;
}

function Form({
  accountId,
  data: editing,
  setData,
}: RecordContentProps<RecordWithProperties>): ReactNode {
  const { properties, record } = editing;

  const isCompleted = record.status === MaintenanceStatusEnum.COMPLETED;

  const [answers, setAnswers] = useState<Answers>({
    description: record.description ?? '',
    estimate: fromCents(record.estimatedAmount),
    plannedDate: record.plannedDate ?? '',
    reportedDate: record.reportedDate,
    title: record.title,
  });

  const [completedDate, setCompletedDate] = useState(
    record.completedDate ?? '',
  );

  const [problems, setProblems] = useState<AnswerProblems>({});

  const [completedProblem, setCompletedProblem] = useState<string | null>(null);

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

  const change = (changes: Partial<Answers>): void => {
    setAnswers({ ...answers, ...changes });
  };

  const save = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setMessage(null);

    const found = {
      ...titleProblems(answers.title),
      ...timingProblems(answers),
    };

    const completion = isCompleted
      ? completionProblem(completedDate, answers.reportedDate)
      : null;

    setProblems(found);
    setCompletedProblem(completion);

    if (hasProblems(found) || completion) {
      setError(MESSAGES.portfolioFieldsInvalid);

      return;
    }

    setBusy(true);
    setError(null);

    const result = await updateMaintenance(accountId, record.id, {
      ...fieldsOf(answers),
      ...(isCompleted ? { completedDate } : {}),
    });

    setBusy(false);

    if (!result.ok) {
      setError(maintenanceFailure(result));

      return;
    }

    setData({ ...editing, record: result.data });
    setMessage(MESSAGES.maintenanceChanged);
  };

  const remove = (): Promise<void> =>
    deleteRecord(
      state,
      () => deleteMaintenance(accountId, record.id),
      maintenanceFailure,
    );

  if (deleted) {
    return (
      <p className="form__status" role="status">
        {MESSAGES.maintenanceDeleted}
      </p>
    );
  }

  return (
    <>
      <p className="form__status" role="status">
        {message}
      </p>
      <Panel
        description={MESSAGES.maintenanceMoveHelp}
        title={propertyName(properties, record.propertyId)}
      >
        <form
          className="form"
          noValidate
          onSubmit={(event) => void save(event)}
        >
          <FormError message={confirming ? null : error} />
          <WhatFields answers={answers} onChange={change} problems={problems} />
          <WhenFields answers={answers} onChange={change} problems={problems} />
          {isCompleted ? (
            <DateField
              error={completedProblem}
              label={MESSAGES.maintenanceCompletedDateLabel}
              onChange={setCompletedDate}
              value={completedDate}
            />
          ) : null}
          <SaveActions busy={busy} />
        </form>
      </Panel>
      <p>
        <Link className="link" href={viewMaintenancePath(record.id)}>
          {MESSAGES.maintenanceBackToRecord}
        </Link>
      </p>
      <DeletePanel
        confirmDescription={MESSAGES.maintenanceDeleteConfirm}
        description={MESSAGES.maintenanceDeleteDescription}
        label={MESSAGES.maintenanceDelete}
        onConfirm={() => void remove()}
        state={state}
      />
    </>
  );
}

export function MaintenanceEdit(): ReactNode {
  return (
    <RecordPage
      back={<BackToMaintenance />}
      content={Form}
      description={MESSAGES.maintenanceChangeDescription}
      editorOf={AreaEnum.MAINTENANCE}
      failure={MaintenanceLoadFailure}
      load={loadWithProperties}
      title={MESSAGES.maintenanceChangeTitle}
    />
  );
}
