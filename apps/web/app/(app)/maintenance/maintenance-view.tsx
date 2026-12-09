'use client';

import type {
  AreaAccess,
  Expense,
  Maintenance,
  MaintenanceRequest,
  Property,
} from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { AccessLevelEnum, MaintenanceStatusEnum } from '@rent-hub/contracts';

import { FormError } from '../../_components/fields';
import { PageHeader, Panel } from '../../_components/page-header';
import { useSession } from '../../_components/session';
import type { ApiResult } from '../../_lib/api';
import { NO_FILTERS, listExpenses } from '../../_lib/expenses-api';
import {
  getMaintenance,
  linkExpense,
  unlinkExpense,
  updateMaintenance,
} from '../../_lib/maintenance-api';
import { DateField, today, useDay } from '../contracts/contracts-shared';
import { RecordDocuments } from '../documents/record-documents';
import {
  expenseTitle,
  loadProperties,
  newExpensePath,
  propertyName,
} from '../expenses/expenses-shared';
import { QuestionPanel, SelectField, money } from '../payments/rent-shared';
import { useLoad, useRecordId } from '../properties/portfolio-shared';
import { SeparatorEnum } from '../../_lib/text';

import {
  BackToMaintenance,
  MaintenanceLoadFailure,
  editMaintenancePath,
  isPending,
  maintenanceFailure,
  statusSentence,
} from './maintenance-shared';

const SINGLE = 1;

interface Viewing {
  // The expenses of the same property, from which a cost can be chosen; empty when the member cannot link.
  candidates: Expense[];
  properties: Property[];
  record: Maintenance;
}

type Day = (date: string) => string;

// Sends a change and shows the outcome; null when it was refused.
type Send = (
  request: Promise<ApiResult<Maintenance>>,
  message: string,
) => Promise<Maintenance | null>;

function canLink(access: AreaAccess): boolean {
  return (
    access.maintenance === AccessLevelEnum.EDITOR &&
    access.expenses !== AccessLevelEnum.NO_ACCESS
  );
}

async function loadViewing(
  accountId: string,
  maintenanceId: string,
  access: AreaAccess,
): Promise<ApiResult<Viewing>> {
  const [record, properties] = await Promise.all([
    getMaintenance(accountId, maintenanceId),
    loadProperties(accountId, access),
  ]);

  if (!record.ok) return record;

  if (!properties.ok) return properties;

  const viewing = {
    candidates: [],
    properties: properties.data,
    record: record.data,
  };

  if (!canLink(access)) return { data: viewing, ok: true };

  const expenses = await listExpenses(accountId, {
    ...NO_FILTERS,
    propertyId: record.data.propertyId,
  });

  if (!expenses.ok) return expenses;

  return {
    data: { ...viewing, candidates: expenses.data.expenses },
    ok: true,
  };
}

function expenseLabel(expense: Expense, day: Day): string {
  return `${expenseTitle(expense)}${SeparatorEnum.LABEL}${day(expense.expenseDate)}`;
}

// Says what the linked expenses add up to: "Custou até agora 420,00 €, em 2 despesas."
function actualSentence(amount: number, count: number): string {
  const noun =
    count === SINGLE ? MESSAGES.expenseCountOne : MESSAGES.expenseCountMany;

  return `${MESSAGES.maintenanceActualStart} ${money(amount)}, ${MESSAGES.maintenanceActualIn} ${count} ${noun}.`;
}

/**
 * The next step of a piece of work, one button for each thing that can happen
 * to it. Completing asks for the day first; the other changes apply at once.
 */
function NextStep({
  accountId,
  busy,
  record,
  send,
}: {
  accountId: string;
  busy: boolean;
  record: Maintenance;
  send: Send;
}): ReactNode {
  const [completing, setCompleting] = useState(false);

  const [date, setDate] = useState(today());

  const [problem, setProblem] = useState<string | null>(null);

  const change = (
    changes: MaintenanceRequest,
    message: string,
  ): Promise<Maintenance | null> =>
    send(updateMaintenance(accountId, record.id, changes), message);

  const complete = async (): Promise<void> => {
    if (date === '') {
      setProblem(MESSAGES.rentDateRequired);

      return;
    }

    if (date < record.reportedDate) {
      setProblem(MESSAGES.maintenanceDateEarly);

      return;
    }

    setProblem(null);

    const changed = await change(
      { completedDate: date, status: MaintenanceStatusEnum.COMPLETED },
      MESSAGES.maintenanceCompleted,
    );

    if (changed) setCompleting(false);
  };

  if (completing) {
    return (
      <QuestionPanel
        backLabel={MESSAGES.contractBack}
        busy={busy}
        error={null}
        onBack={() => setCompleting(false)}
        onSubmit={() => void complete()}
        submitLabel={MESSAGES.maintenanceCompleteConfirm}
        title={MESSAGES.maintenanceCompleteQuestion}
      >
        <DateField
          error={problem}
          label={MESSAGES.maintenanceCompletedDateLabel}
          onChange={setDate}
          value={date}
        />
      </QuestionPanel>
    );
  }

  return (
    <section className="next">
      <h2 className="panel__title">{MESSAGES.maintenanceWhatNext}</h2>
      <div className="form__actions">
        {record.status === MaintenanceStatusEnum.OPEN ? (
          <button
            className="button button--primary"
            disabled={busy}
            onClick={() =>
              void change(
                { status: MaintenanceStatusEnum.IN_PROGRESS },
                MESSAGES.maintenanceStarted,
              )
            }
            type="button"
          >
            {MESSAGES.maintenanceStart}
          </button>
        ) : null}
        {isPending(record) ? (
          <button
            className={
              record.status === MaintenanceStatusEnum.IN_PROGRESS
                ? 'button button--primary'
                : 'button'
            }
            disabled={busy}
            onClick={() => {
              setProblem(null);
              setCompleting(true);
            }}
            type="button"
          >
            {MESSAGES.maintenanceComplete}
          </button>
        ) : null}
        {record.status === MaintenanceStatusEnum.IN_PROGRESS ? (
          <button
            className="button"
            disabled={busy}
            onClick={() =>
              void change(
                { status: MaintenanceStatusEnum.OPEN },
                MESSAGES.maintenanceStopped,
              )
            }
            type="button"
          >
            {MESSAGES.maintenanceStop}
          </button>
        ) : null}
        {isPending(record) ? (
          <button
            className="button"
            disabled={busy}
            onClick={() =>
              void change(
                { status: MaintenanceStatusEnum.CANCELLED },
                MESSAGES.maintenanceCancelled,
              )
            }
            type="button"
          >
            {MESSAGES.maintenanceCancel}
          </button>
        ) : (
          <button
            className="button button--primary"
            disabled={busy}
            onClick={() =>
              void change(
                { status: MaintenanceStatusEnum.OPEN },
                MESSAGES.maintenanceReopened,
              )
            }
            type="button"
          >
            {MESSAGES.maintenanceReopen}
          </button>
        )}
      </div>
    </section>
  );
}

// Chooses one of the property's expenses as an actual cost of the work.
function LinkExpense({
  accountId,
  busy,
  candidates,
  day,
  record,
  send,
}: {
  accountId: string;
  busy: boolean;
  candidates: readonly Expense[];
  day: Day;
  record: Maintenance;
  send: Send;
}): ReactNode {
  const [choice, setChoice] = useState('');

  // The choice is kept only while that expense can still be chosen.
  const chosen =
    candidates.find((expense) => expense.id === choice) ?? candidates.at(0);

  if (!chosen) return <p>{MESSAGES.maintenanceLinkNone}</p>;

  return (
    <div className="form">
      <SelectField
        help={MESSAGES.maintenanceLinkHelp}
        label={MESSAGES.maintenanceLinkLabel}
        onChange={setChoice}
        value={chosen.id}
      >
        {candidates.map((expense) => (
          <option key={expense.id} value={expense.id}>
            {expenseLabel(expense, day)}
          </option>
        ))}
      </SelectField>
      <div className="form__actions">
        <button
          className="button"
          disabled={busy}
          onClick={() =>
            void send(
              linkExpense(accountId, record.id, chosen.id),
              MESSAGES.maintenanceLinked,
            )
          }
          type="button"
        >
          {MESSAGES.maintenanceLink}
        </button>
      </div>
    </div>
  );
}

/**
 * The estimate and the actual costs, kept apart. The actual cost is the sum of
 * the linked expenses, which a member without access to expenses does not see.
 */
function Costs({
  accountId,
  busy,
  candidates,
  day,
  record,
  send,
}: {
  accountId: string;
  busy: boolean;
  candidates: readonly Expense[];
  day: Day;
  record: Maintenance;
  send: Send;
}): ReactNode {
  const { account } = useSession();

  const { expenses } = record;

  const linking = canLink(account.access);

  const canRecordExpense =
    account.access.expenses === AccessLevelEnum.EDITOR &&
    account.access.properties !== AccessLevelEnum.NO_ACCESS;

  return (
    <Panel title={MESSAGES.maintenanceCostsTitle}>
      <p>
        {record.estimatedAmount === null
          ? MESSAGES.maintenanceEstimateNone
          : `${MESSAGES.maintenanceEstimateStart} ${money(record.estimatedAmount)}.`}
      </p>
      {expenses === null ? (
        <p className="notice">{MESSAGES.maintenanceCostsHidden}</p>
      ) : null}
      {expenses?.length === 0 ? <p>{MESSAGES.maintenanceActualNone}</p> : null}
      {expenses && expenses.length > 0 ? (
        <>
          <p>{actualSentence(record.actualAmount ?? 0, expenses.length)}</p>
          <ul className="records">
            {expenses.map((expense) => (
              <li className="records__item" key={expense.id}>
                <div className="records__row records__row--wrap">
                  <div>
                    <p className="records__title">{expenseTitle(expense)}</p>
                    <p className="records__text">
                      {day(expense.expenseDate)}.
                      {expense.description ? ` ${expense.description}` : null}
                    </p>
                  </div>
                  {linking ? (
                    <div className="records__actions">
                      <button
                        aria-label={`${MESSAGES.maintenanceUnlink} ${expenseLabel(expense, day)}`}
                        className="button"
                        disabled={busy}
                        onClick={() =>
                          void send(
                            unlinkExpense(accountId, record.id, expense.id),
                            MESSAGES.maintenanceUnlinked,
                          )
                        }
                        type="button"
                      >
                        {MESSAGES.maintenanceUnlink}
                      </button>
                    </div>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {linking && expenses ? (
        <LinkExpense
          accountId={accountId}
          busy={busy}
          candidates={candidates.filter(
            (candidate) =>
              !expenses.some((expense) => expense.id === candidate.id),
          )}
          day={day}
          record={record}
          send={send}
        />
      ) : null}
      {linking && canRecordExpense ? (
        <p>
          <Link className="link" href={newExpensePath(record.propertyId)}>
            {MESSAGES.maintenanceNewExpense}
          </Link>
        </p>
      ) : null}
    </Panel>
  );
}

function Record({
  accountId,
  onChanged,
  viewing,
}: {
  accountId: string;
  onChanged: (record: Maintenance) => void;
  viewing: Viewing;
}): ReactNode {
  const { account } = useSession();

  const day = useDay();

  const { candidates, properties, record } = viewing;

  const [message, setMessage] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);

  const isEditor = account.access.maintenance === AccessLevelEnum.EDITOR;

  const send: Send = async (request, done) => {
    setBusy(true);
    setError(null);
    setMessage(null);

    const result = await request;

    setBusy(false);

    if (!result.ok) {
      setError(maintenanceFailure(result));

      return null;
    }

    onChanged(result.data);
    setMessage(done);

    return result.data;
  };

  return (
    <>
      <p className="form__status" role="status">
        {message}
      </p>
      <FormError message={error} />
      <Panel title={record.title}>
        <p>
          {propertyName(properties, record.propertyId)}.{' '}
          {statusSentence(record, day)}
        </p>
        {record.description ? <p>{record.description}</p> : null}
        {isEditor ? (
          <div className="form__actions">
            <Link className="button" href={editMaintenancePath(record.id)}>
              {MESSAGES.maintenanceChange}
            </Link>
          </div>
        ) : null}
      </Panel>
      {isEditor ? (
        <NextStep
          accountId={accountId}
          busy={busy}
          record={record}
          send={send}
        />
      ) : null}
      <Costs
        accountId={accountId}
        busy={busy}
        candidates={candidates}
        day={day}
        record={record}
        send={send}
      />
      <RecordDocuments
        record={{ recordId: record.id, recordType: 'maintenance' }}
      />
    </>
  );
}

function Loaded({ maintenanceId }: { maintenanceId: string }): ReactNode {
  const { account } = useSession();

  const { retry, setData, state } = useLoad(maintenanceId, () =>
    loadViewing(account.id, maintenanceId, account.access),
  );

  if (state.status === 'loading') {
    return <p role="status">{MESSAGES.loading}</p>;
  }

  if (state.status === 'failed') {
    return <MaintenanceLoadFailure failure={state.failure} onRetry={retry} />;
  }

  return (
    <Record
      accountId={account.id}
      onChanged={(record) => setData({ ...state.data, record })}
      viewing={state.data}
    />
  );
}

export function MaintenanceView(): ReactNode {
  const maintenanceId = useRecordId();

  return (
    <>
      <PageHeader
        description={MESSAGES.maintenanceViewDescription}
        title={MESSAGES.maintenanceViewTitle}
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
