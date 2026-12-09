'use client';

import type {
  DepositBalanceDetails,
  ExpectedRent,
  RentChange,
  RentLedger,
  RentReceipt,
} from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { AccessLevelEnum, RentStatusEnum } from '@rent-hub/contracts';

import { ConfirmDialog } from '../../_components/confirm-dialog';
import { PageHeader, Panel } from '../../_components/page-header';
import { useSession } from '../../_components/session';
import type { ApiFailure, ApiResult } from '../../_lib/api';
import {
  cancelRentChange,
  deleteDepositMovement,
  deleteExpectedRent,
  deleteRentReceipt,
  deleteRentReduction,
  getRentLedger,
  reenableRentPeriod,
  setRentScheduleAutomatic,
  updateRentReceipt,
} from '../../_lib/rent-api';
import { useDay } from '../contracts/contracts-shared';
import { useLoad, useRecordId } from '../properties/portfolio-shared';

import { ReceiptSteps } from './receipt-steps';
import {
  ChangeApply,
  ChangeForm,
  DepositForm,
  EntryForm,
  ReductionForm,
  negativeDepositWarning,
} from './rent-forms';
import {
  RentChanges,
  RentDeposit,
  RentEntries,
  RentHeldPeriods,
  RentHistory,
  RentReceipts,
} from './rent-sections';
import type { SectionActions } from './rent-sections';
import {
  BackToPayments,
  RentLoadFailure,
  money,
  rentFailure,
  rentLabel,
  rentSignerNames,
  rentSpaceName,
} from './rent-shared';
import type { Day } from './rent-shared';
import { ScheduleSteps } from './schedule-steps';

// The one form open on the page, if any.
type Mode =
  | { kind: 'apply'; change: RentChange }
  | { kind: 'change' }
  | { kind: 'deposit' }
  | { kind: 'entry'; rent: ExpectedRent | null }
  | { kind: 'receipt'; receipt: RentReceipt | null }
  | { kind: 'reduction'; rent: ExpectedRent }
  | { kind: 'schedule' };

// A change that asks "are you sure?" first. It gets the negative deposit balance the landlord accepted, if any.
interface Question {
  confirmLabel: string;
  description: string;
  run: (confirmedBalance: number | null) => Promise<ApiFailure | null>;
  title: string;
}

interface Next {
  text: string;
  title: string;
}

function byDueDate(first: ExpectedRent, second: ExpectedRent): number {
  return first.dueDate.localeCompare(second.dueDate);
}

// Says what the rent of the contract is waiting for, most pressing first.
function nextOf(ledger: RentLedger, day: Day): Next {
  const unpaid = ledger.expectedRents
    .filter((rent) => rent.status !== RentStatusEnum.SETTLED)
    .sort(byDueDate);

  const oldest = unpaid[0];

  if (ledger.expectedRents.length === 0) {
    return {
      text: MESSAGES.rentNextNoneText,
      title: MESSAGES.rentNextNoneTitle,
    };
  }

  if (!oldest) {
    return {
      text: MESSAGES.rentNextPaidText,
      title: MESSAGES.rentNextPaidTitle,
    };
  }

  if (oldest.status === RentStatusEnum.OVERDUE) {
    return {
      text: `${MESSAGES.rentEntryRemaining} ${money(ledger.summary.overdueAmount)}. ${MESSAGES.rentNextLateOldest} ${rentLabel(oldest, day)}, ${MESSAGES.rentNextLateSince} ${day(oldest.dueDate)}.`,
      title: MESSAGES.rentNextLateTitle,
    };
  }

  return {
    text: `${rentLabel(oldest, day)}: ${MESSAGES.rentNextRemaining} ${money(oldest.remainingAmount)}.`,
    title: `${MESSAGES.rentNextDueTitle} ${day(oldest.dueDate)}`,
  };
}

function Loaded({ contractId }: { contractId: string }): ReactNode {
  const { account } = useSession();

  const day = useDay();

  const nextId = useId();

  const { retry, setData, state } = useLoad(`${account.id}:${contractId}`, () =>
    getRentLedger(account.id, contractId),
  );

  const [mode, setMode] = useState<Mode | null>(null);

  const [question, setQuestion] = useState<Question | null>(null);

  const [warning, setWarning] = useState<DepositBalanceDetails | null>(null);

  const [busy, setBusy] = useState(false);

  const [error, setError] = useState<string | null>(null);

  const [status, setStatus] = useState('');

  const [isHistoryShown, setIsHistoryShown] = useState(false);

  const [version, setVersion] = useState(0);

  if (state.status === 'loading') {
    return (
      <>
        <PageHeader
          description={MESSAGES.rentViewDescription}
          title={MESSAGES.areaPayments}
        />
        <p role="status">{MESSAGES.loading}</p>
      </>
    );
  }

  if (state.status === 'failed') {
    return (
      <>
        <PageHeader
          description={MESSAGES.rentViewDescription}
          title={MESSAGES.areaPayments}
        />
        <RentLoadFailure failure={state.failure} onRetry={retry} />
        <BackToPayments />
      </>
    );
  }

  const ledger = state.data;

  const { contract } = ledger;

  const canEdit = account.access.payments === AccessLevelEnum.EDITOR;

  const next = nextOf(ledger, day);

  const done = (updated: RentLedger, message: string): void => {
    setData(updated);

    setMode(null);

    setQuestion(null);

    setWarning(null);

    setBusy(false);

    setError(null);

    setStatus(message);

    setVersion((previous) => previous + 1);
  };

  const begin = (): void => {
    setError(null);

    setStatus('');
  };

  const open = (target: Mode) => (): void => {
    begin();

    setMode(target);
  };

  const ask = (target: Question): void => {
    begin();

    setWarning(null);

    setQuestion(target);
  };

  // For a change that answers with the records.
  const settled = async (
    request: Promise<ApiResult<RentLedger>>,
    message: string,
  ): Promise<ApiFailure | null> => {
    const result = await request;

    if (!result.ok) return result;

    done(result.data, message);

    return null;
  };

  // For a deletion, which answers with nothing: the records are read again.
  const removed = async (
    request: Promise<ApiResult<true>>,
    message: string,
  ): Promise<ApiFailure | null> => {
    const result = await request;

    return result.ok
      ? settled(getRentLedger(account.id, contractId), message)
      : result;
  };

  const direct = (
    request: () => Promise<ApiResult<RentLedger>>,
    message: string,
  ): void => {
    begin();

    setBusy(true);

    void settled(request(), message).then((failure) => {
      if (!failure) return;

      setBusy(false);

      setError(rentFailure(failure));
    });
  };

  const confirm = (): void => {
    if (!question) return;

    setBusy(true);

    setError(null);

    void question.run(warning?.resultingBalance ?? null).then((failure) => {
      if (!failure) return;

      setBusy(false);

      setWarning(failure.balances);

      setError(failure.balances ? null : rentFailure(failure));
    });
  };

  const actions: SectionActions = {
    addDeposit: open({ kind: 'deposit' }),
    addEntry: open({ kind: 'entry', rent: null }),
    addReduction: (rent) => open({ kind: 'reduction', rent })(),
    applyChange: (change) => open({ change, kind: 'apply' })(),
    cancelChange: (change) =>
      ask({
        confirmLabel: MESSAGES.rentChangeCancel,
        description: MESSAGES.rentChangeCancelConfirm,
        run: () =>
          settled(
            cancelRentChange(account.id, change.id),
            MESSAGES.rentChangeCancelled,
          ),
        title: MESSAGES.rentChangeCancel,
      }),
    changeEntry: (rent) => open({ kind: 'entry', rent })(),
    changeReceipt: (receipt) => open({ kind: 'receipt', receipt })(),
    clearReceipt: (receipt) =>
      ask({
        confirmLabel: MESSAGES.rentReceiptClear,
        description: MESSAGES.rentReceiptClearConfirm,
        run: () =>
          settled(
            updateRentReceipt(account.id, receipt.id, { allocations: [] }),
            MESSAGES.rentReceiptCleared,
          ),
        title: MESSAGES.rentReceiptClear,
      }),
    deleteEntry: (rent) =>
      ask({
        confirmLabel: MESSAGES.rentEntryDelete,
        description: MESSAGES.rentEntryDeleteConfirm,
        run: () =>
          removed(
            deleteExpectedRent(account.id, rent.id),
            MESSAGES.rentEntryDeleted,
          ),
        title: `${MESSAGES.rentEntryDelete}: ${rentLabel(rent, day)}`,
      }),
    deleteMovement: (movement) =>
      ask({
        confirmLabel: MESSAGES.rentDepositDelete,
        description: MESSAGES.rentDepositDeleteConfirm,
        run: (confirmedBalance) =>
          removed(
            deleteDepositMovement(account.id, movement.id, confirmedBalance),
            MESSAGES.rentDepositDeleted,
          ),
        title: MESSAGES.rentDepositDeleteTitle,
      }),
    deleteReceipt: (receipt) =>
      ask({
        confirmLabel: MESSAGES.rentReceiptDelete,
        description: MESSAGES.rentReceiptDeleteConfirm,
        run: () =>
          removed(
            deleteRentReceipt(account.id, receipt.id),
            MESSAGES.rentReceiptDeleted,
          ),
        title: `${MESSAGES.rentReceiptDelete}: ${money(receipt.amount)}`,
      }),
    deleteReduction: (reduction) =>
      ask({
        confirmLabel: MESSAGES.rentReductionRemove,
        description: MESSAGES.rentReductionRemoveConfirm,
        run: () =>
          settled(
            deleteRentReduction(account.id, reduction.id),
            MESSAGES.rentReductionRemoved,
          ),
        title: `${MESSAGES.rentReductionRemove}: ${money(reduction.amount)}`,
      }),
    proposeChange: open({ kind: 'change' }),
    reenable: (period) =>
      ask({
        confirmLabel: MESSAGES.rentHeldReenable,
        description: MESSAGES.rentHeldReenableConfirm,
        run: () =>
          settled(
            reenableRentPeriod(account.id, contractId, period),
            MESSAGES.rentHeldReenabled,
          ),
        title: MESSAGES.rentHeldReenable,
      }),
  };

  const form = { accountId: account.id, ledger, onCancel: () => setMode(null) };

  const sections = { actions, busy, canEdit, ledger };

  const hasRents = ledger.expectedRents.length > 0;

  return (
    <>
      <PageHeader
        description={`${rentSignerNames(contract)} · ${day(contract.startDate)} ${MESSAGES.contractDateTo} ${day(contract.endDate)}`}
        title={rentSpaceName(contract)}
      />
      <p className="form__status" role="status">
        {status}
      </p>
      {question === null && error ? (
        <p className="notice notice--danger" role="alert">
          {error}
        </p>
      ) : null}
      <section aria-labelledby={nextId} className="next">
        <h2 className="panel__title" id={nextId}>
          {next.title}
        </h2>
        <p>{next.text}</p>
        {ledger.summary.creditAmount > 0 ? (
          <p>
            {MESSAGES.rentCreditText} {money(ledger.summary.creditAmount)}.
          </p>
        ) : null}
        {canEdit && mode === null ? (
          <div className="form__actions">
            {hasRents ? (
              <button
                className="button button--primary"
                disabled={busy}
                onClick={open({ kind: 'receipt', receipt: null })}
                type="button"
              >
                {MESSAGES.rentReceiptAdd}
              </button>
            ) : (
              <>
                <button
                  className="button button--primary"
                  disabled={busy}
                  onClick={open({ kind: 'schedule' })}
                  type="button"
                >
                  {MESSAGES.rentScheduleOpen}
                </button>
                <button
                  className="button"
                  disabled={busy}
                  onClick={actions.addEntry}
                  type="button"
                >
                  {MESSAGES.rentEntryAdd}
                </button>
              </>
            )}
          </div>
        ) : null}
      </section>
      {mode?.kind === 'receipt' ? (
        <ReceiptSteps
          {...form}
          key={mode.receipt?.id}
          onDone={done}
          receipt={mode.receipt}
        />
      ) : null}
      {mode?.kind === 'schedule' ? (
        <ScheduleSteps {...form} onDone={done} />
      ) : null}
      {mode?.kind === 'entry' ? (
        <EntryForm
          {...form}
          key={mode.rent?.id}
          onDone={done}
          rent={mode.rent}
        />
      ) : null}
      {mode?.kind === 'reduction' ? (
        <ReductionForm
          {...form}
          key={mode.rent.id}
          onDone={done}
          rent={mode.rent}
        />
      ) : null}
      {mode?.kind === 'deposit' ? (
        <DepositForm {...form} onDone={done} />
      ) : null}
      {mode?.kind === 'change' ? <ChangeForm {...form} onDone={done} /> : null}
      {mode?.kind === 'apply' ? (
        <ChangeApply
          {...form}
          change={mode.change}
          key={mode.change.id}
          onDone={done}
        />
      ) : null}
      {mode === null ? (
        <>
          <RentEntries {...sections} />
          <RentReceipts {...sections} />
          <RentDeposit {...sections} />
          <RentChanges {...sections} />
          <RentHeldPeriods {...sections} />
          <Panel
            description={MESSAGES.rentOtherDescription}
            title={MESSAGES.contractOtherActionsTitle}
          >
            <div className="form__actions">
              {canEdit ? (
                <>
                  <button
                    className="button"
                    disabled={busy}
                    onClick={open({ kind: 'schedule' })}
                    type="button"
                  >
                    {MESSAGES.rentScheduleOpen}
                  </button>
                  <button
                    className="button"
                    disabled={busy}
                    onClick={actions.addEntry}
                    type="button"
                  >
                    {MESSAGES.rentEntryAdd}
                  </button>
                </>
              ) : null}
              {canEdit && ledger.schedule ? (
                <button
                  className="button"
                  disabled={busy}
                  onClick={() => {
                    const automatic = !ledger.schedule?.automatic;

                    direct(
                      () =>
                        setRentScheduleAutomatic(
                          account.id,
                          contractId,
                          automatic,
                        ),
                      automatic
                        ? MESSAGES.rentAutomaticOn
                        : MESSAGES.rentAutomaticOff,
                    );
                  }}
                  type="button"
                >
                  {ledger.schedule.automatic
                    ? MESSAGES.rentAutomaticStop
                    : MESSAGES.rentAutomaticStart}
                </button>
              ) : null}
              <button
                aria-expanded={isHistoryShown}
                className="button"
                onClick={() => setIsHistoryShown((previous) => !previous)}
                type="button"
              >
                {isHistoryShown
                  ? MESSAGES.rentHistoryHide
                  : MESSAGES.rentHistoryShow}
              </button>
            </div>
            {isHistoryShown ? (
              <RentHistory
                accountId={account.id}
                contractId={contractId}
                version={version}
              />
            ) : null}
          </Panel>
        </>
      ) : null}
      <BackToPayments />
      <ConfirmDialog
        busy={busy}
        confirmLabel={
          warning
            ? MESSAGES.rentDepositDeleteAnyway
            : (question?.confirmLabel ?? '')
        }
        description={
          warning
            ? negativeDepositWarning(warning)
            : (question?.description ?? '')
        }
        error={question === null ? null : error}
        onCancel={() => {
          setQuestion(null);

          setWarning(null);

          setError(null);
        }}
        onConfirm={confirm}
        open={question !== null}
        title={question?.title ?? ''}
      />
    </>
  );
}

export function RentView(): ReactNode {
  const contractId = useRecordId();

  if (!contractId) {
    return (
      <>
        <PageHeader
          description={MESSAGES.rentViewDescription}
          title={MESSAGES.areaPayments}
        />
        <p className="notice">{MESSAGES.portfolioMissingRecord}</p>
        <BackToPayments />
      </>
    );
  }

  return <Loaded contractId={contractId} key={contractId} />;
}
