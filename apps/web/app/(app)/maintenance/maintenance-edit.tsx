'use client';

import type { AreaAccess, Maintenance, Property } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { AccessLevelEnum, MaintenanceStatusEnum } from '@rent-hub/contracts';

import { ConfirmDialog } from '../../_components/confirm-dialog';
import { FormError } from '../../_components/fields';
import { PageHeader, Panel } from '../../_components/page-header';
import { useSession } from '../../_components/session';
import type { ApiResult } from '../../_lib/api';
import {
  deleteMaintenance,
  getMaintenance,
  updateMaintenance,
} from '../../_lib/maintenance-api';
import { DateField, fromCents } from '../contracts/contracts-shared';
import { loadProperties, propertyName } from '../expenses/expenses-shared';
import { useLoad, useRecordId } from '../properties/portfolio-shared';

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

interface Editing {
  properties: Property[];
  record: Maintenance;
}

async function loadEditing(
  accountId: string,
  maintenanceId: string,
  access: AreaAccess,
): Promise<ApiResult<Editing>> {
  const [record, properties] = await Promise.all([
    getMaintenance(accountId, maintenanceId),
    loadProperties(accountId, access),
  ]);

  if (!record.ok) return record;

  if (!properties.ok) return properties;

  return {
    data: { properties: properties.data, record: record.data },
    ok: true,
  };
}

// What is wrong with the completion date of a completed record; null when it can be sent.
function completionProblem(date: string, reportedDate: string): string | null {
  if (date === '') return MESSAGES.rentDateRequired;

  return date < reportedDate ? MESSAGES.maintenanceDateEarly : null;
}

function Form({
  accountId,
  editing,
  onSaved,
}: {
  accountId: string;
  editing: Editing;
  onSaved: (record: Maintenance) => void;
}): ReactNode {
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

  const [error, setError] = useState<string | null>(null);

  const [message, setMessage] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);

  const [confirming, setConfirming] = useState(false);

  const [deleted, setDeleted] = useState(false);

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

    onSaved(result.data);
    setMessage(MESSAGES.maintenanceChanged);
  };

  const remove = async (): Promise<void> => {
    setBusy(true);
    setError(null);

    const result = await deleteMaintenance(accountId, record.id);

    setBusy(false);

    if (!result.ok) {
      setError(maintenanceFailure(result));

      return;
    }

    setConfirming(false);
    setDeleted(true);
  };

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
      <p>
        <Link className="link" href={viewMaintenancePath(record.id)}>
          {MESSAGES.maintenanceBackToRecord}
        </Link>
      </p>
      <Panel
        description={MESSAGES.maintenanceDeleteDescription}
        title={MESSAGES.maintenanceDelete}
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
            {MESSAGES.maintenanceDelete}
          </button>
        </div>
      </Panel>
      <ConfirmDialog
        busy={busy}
        confirmLabel={MESSAGES.maintenanceDelete}
        description={MESSAGES.maintenanceDeleteConfirm}
        error={confirming ? error : null}
        onCancel={() => {
          setError(null);
          setConfirming(false);
        }}
        onConfirm={() => void remove()}
        open={confirming}
        title={MESSAGES.maintenanceDelete}
      />
    </>
  );
}

function Loaded({ maintenanceId }: { maintenanceId: string }): ReactNode {
  const { account } = useSession();

  const { retry, setData, state } = useLoad(maintenanceId, () =>
    loadEditing(account.id, maintenanceId, account.access),
  );

  if (state.status === 'loading') {
    return <p role="status">{MESSAGES.loading}</p>;
  }

  if (state.status === 'failed') {
    return <MaintenanceLoadFailure failure={state.failure} onRetry={retry} />;
  }

  if (account.access.maintenance !== AccessLevelEnum.EDITOR) {
    return <p className="notice">{MESSAGES.portfolioErrorForbidden}</p>;
  }

  return (
    <Form
      accountId={account.id}
      editing={state.data}
      onSaved={(record) => setData({ ...state.data, record })}
    />
  );
}

export function MaintenanceEdit(): ReactNode {
  const maintenanceId = useRecordId();

  return (
    <>
      <PageHeader
        description={MESSAGES.maintenanceChangeDescription}
        title={MESSAGES.maintenanceChangeTitle}
      />
      {maintenanceId ? (
        <Loaded key={maintenanceId} maintenanceId={maintenanceId} />
      ) : (
        <p className="notice">{MESSAGES.portfolioMissingRecord}</p>
      )}
      <BackToMaintenance />
    </>
  );
}
