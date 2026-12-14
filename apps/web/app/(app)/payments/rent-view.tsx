'use client';

import type {
  DepositBalanceDetails,
  ExpectedRent,
  RentChange,
  RentLedger,
  RentReceipt,
} from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { AccessLevelEnum, RentStatusEnum } from '@rent-hub/contracts';

import { ConfirmDialog, NextSection, PageHeader, Panel, useSession } from '../../_components';
import type { ApiFailure, ApiResult } from '../../_lib';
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
} from '../../_lib';
import { useDay } from '../contracts';
import { LetterQuestion, rentChangeLetter, useLetters } from '../documents';
import { LoadPending, useLoad, useRecordId } from '../properties';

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

// The rent change just proposed, when the landlord said that the tenant was told of it.
function announcedChangeId(before: RentLedger, after: RentLedger): string | null {
  const added = after.rentChanges.find(
    (change) =>
      change.noticeSentDate !== null && !before.rentChanges.some(({ id }) => id === change.id),
  );

  return added?.id ?? null;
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

interface FormBase {
  accountId: string;
  ledger: RentLedger;
  onCancel: () => void;
}

type Done = (updated: RentLedger, message: string) => void;

// The form for the open mode.
function ModeForm({ form, mode, onDone }: { form: FormBase; mode: Mode; onDone: Done }): ReactNode {
  switch (mode.kind) {
    case 'receipt':
      return (
        <ReceiptSteps {...form} key={mode.receipt?.id} onDone={onDone} receipt={mode.receipt} />
      );
    case 'schedule':
      return <ScheduleSteps {...form} onDone={onDone} />;
    case 'entry':
      return <EntryForm {...form} key={mode.rent?.id} onDone={onDone} rent={mode.rent} />;
    case 'reduction':
      return <ReductionForm {...form} key={mode.rent.id} onDone={onDone} rent={mode.rent} />;
    case 'deposit':
      return <DepositForm {...form} onDone={onDone} />;
    case 'change':
      return <ChangeForm {...form} onDone={onDone} />;
    case 'apply':
      return <ChangeApply {...form} change={mode.change} key={mode.change.id} onDone={onDone} />;
  }
}

// The buttons that create the rents: a schedule, or one rent by hand.
function CreateRentButtons({
  busy,
  onAddEntry,
  onSchedule,
  primary,
}: {
  busy: boolean;
  onAddEntry: () => void;
  onSchedule: () => void;
  primary: boolean;
}): ReactNode {
  return (
    <>
      <button
        className={primary ? 'button button--primary' : 'button'}
        disabled={busy}
        onClick={onSchedule}
        type="button"
      >
        {MESSAGES.rentScheduleOpen}
      </button>
      <button className="button" disabled={busy} onClick={onAddEntry} type="button">
        {MESSAGES.rentEntryAdd}
      </button>
    </>
  );
}

// What to do next, with the button that starts it.
function RentNextStep({
  busy,
  ledger,
  next,
  onAddEntry,
  onReceipt,
  onSchedule,
  showActions,
}: {
  busy: boolean;
  ledger: RentLedger;
  next: Next;
  onAddEntry: () => void;
  onReceipt: () => void;
  onSchedule: () => void;
  showActions: boolean;
}): ReactNode {
  const hasRents = ledger.expectedRents.length > 0;

  return (
    <NextSection text={next.text} title={next.title}>
      {ledger.summary.creditAmount > 0 ? (
        <p>
          {MESSAGES.rentCreditText} {money(ledger.summary.creditAmount)}.
        </p>
      ) : null}
      {showActions ? (
        <div className="form__actions">
          {hasRents ? (
            <button
              className="button button--primary"
              disabled={busy}
              onClick={onReceipt}
              type="button"
            >
              {MESSAGES.rentReceiptAdd}
            </button>
          ) : (
            <CreateRentButtons
              busy={busy}
              onAddEntry={onAddEntry}
              onSchedule={onSchedule}
              primary
            />
          )}
        </div>
      ) : null}
    </NextSection>
  );
}

// The less frequent actions and the history of changes.
function OtherActions({
  accountId,
  busy,
  canEdit,
  contractId,
  isHistoryShown,
  ledger,
  onAddEntry,
  onAutomatic,
  onHistory,
  onSchedule,
  version,
}: {
  accountId: string;
  busy: boolean;
  canEdit: boolean;
  contractId: string;
  isHistoryShown: boolean;
  ledger: RentLedger;
  onAddEntry: () => void;
  onAutomatic: (automatic: boolean) => void;
  onHistory: () => void;
  onSchedule: () => void;
  version: number;
}): ReactNode {
  const { schedule } = ledger;

  return (
    <Panel description={MESSAGES.rentOtherDescription} title={MESSAGES.contractOtherActionsTitle}>
      <div className="form__actions">
        {canEdit ? (
          <CreateRentButtons
            busy={busy}
            onAddEntry={onAddEntry}
            onSchedule={onSchedule}
            primary={false}
          />
        ) : null}
        {canEdit && schedule ? (
          <button
            className="button"
            disabled={busy}
            onClick={() => onAutomatic(!schedule.automatic)}
            type="button"
          >
            {schedule.automatic ? MESSAGES.rentAutomaticStop : MESSAGES.rentAutomaticStart}
          </button>
        ) : null}
        <button aria-expanded={isHistoryShown} className="button" onClick={onHistory} type="button">
          {isHistoryShown ? MESSAGES.rentHistoryHide : MESSAGES.rentHistoryShow}
        </button>
      </div>
      {isHistoryShown ? (
        <RentHistory accountId={accountId} contractId={contractId} version={version} />
      ) : null}
    </Panel>
  );
}

function Loaded({ contractId }: { contractId: string }): ReactNode {
  const { account } = useSession();

  const day = useDay();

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

  // The rent change whose letter is asked for, right after it was proposed.
  const [askedChangeId, setAskedChangeId] = useState<string | null>(null);

  const letters = useLetters(
    contractId,
    state.status === 'ready' && state.data.rentChanges.length > 0,
  );

  if (state.status !== 'ready') {
    return (
      <>
        <PageHeader description={MESSAGES.rentViewDescription} title={MESSAGES.areaPayments} />
        <LoadPending failure={RentLoadFailure} onRetry={retry} state={state} />
        {state.status === 'failed' ? <BackToPayments /> : null}
      </>
    );
  }

  const ledger = state.data;

  const { contract } = ledger;

  const canEdit = account.access.payments === AccessLevelEnum.EDITOR;

  const next = nextOf(ledger, day);

  const done = (updated: RentLedger, message: string): void => {
    setData(updated);

    setAskedChangeId(announcedChangeId(ledger, updated));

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

    return result.ok ? settled(getRentLedger(account.id, contractId), message) : result;
  };

  const direct = (request: () => Promise<ApiResult<RentLedger>>, message: string): void => {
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
        run: () => settled(cancelRentChange(account.id, change.id), MESSAGES.rentChangeCancelled),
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
        run: () => removed(deleteExpectedRent(account.id, rent.id), MESSAGES.rentEntryDeleted),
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
        run: () => removed(deleteRentReceipt(account.id, receipt.id), MESSAGES.rentReceiptDeleted),
        title: `${MESSAGES.rentReceiptDelete}: ${money(receipt.amount)}`,
      }),
    deleteReduction: (reduction) =>
      ask({
        confirmLabel: MESSAGES.rentReductionRemove,
        description: MESSAGES.rentReductionRemoveConfirm,
        run: () =>
          settled(deleteRentReduction(account.id, reduction.id), MESSAGES.rentReductionRemoved),
        title: `${MESSAGES.rentReductionRemove}: ${money(reduction.amount)}`,
      }),
    proposeChange: open({ kind: 'change' }),
    reenable: (period) =>
      ask({
        confirmLabel: MESSAGES.rentHeldReenable,
        description: MESSAGES.rentHeldReenableConfirm,
        run: () =>
          settled(reenableRentPeriod(account.id, contractId, period), MESSAGES.rentHeldReenabled),
        title: MESSAGES.rentHeldReenable,
      }),
  };

  const form = { accountId: account.id, ledger, onCancel: () => setMode(null) };

  const sections = { actions, busy, canEdit, ledger };

  const schedule = open({ kind: 'schedule' });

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
      <RentNextStep
        busy={busy}
        ledger={ledger}
        next={next}
        onAddEntry={actions.addEntry}
        onReceipt={open({ kind: 'receipt', receipt: null })}
        onSchedule={schedule}
        showActions={canEdit && mode === null}
      />
      {mode === null && askedChangeId !== null ? (
        <LetterQuestion
          contractId={contractId}
          isBoxed
          letter={rentChangeLetter(askedChangeId)}
          letters={letters}
          onLater={() => setAskedChangeId(null)}
        />
      ) : null}
      {mode === null ? null : <ModeForm form={form} mode={mode} onDone={done} />}
      {mode === null ? (
        <>
          <RentEntries {...sections} />
          <RentReceipts {...sections} />
          <RentDeposit {...sections} />
          <RentChanges
            {...sections}
            letters={letters}
            onDownloaded={() => {
              setError(null);

              setStatus(MESSAGES.documentDownloaded);
            }}
            onFailed={setError}
          />
          <RentHeldPeriods {...sections} />
          <OtherActions
            accountId={account.id}
            busy={busy}
            canEdit={canEdit}
            contractId={contractId}
            isHistoryShown={isHistoryShown}
            ledger={ledger}
            onAddEntry={actions.addEntry}
            onAutomatic={(automatic) =>
              direct(
                () => setRentScheduleAutomatic(account.id, contractId, automatic),
                automatic ? MESSAGES.rentAutomaticOn : MESSAGES.rentAutomaticOff,
              )
            }
            onHistory={() => setIsHistoryShown((previous) => !previous)}
            onSchedule={schedule}
            version={version}
          />
        </>
      ) : null}
      <BackToPayments />
      <ConfirmDialog
        busy={busy}
        confirmLabel={warning ? MESSAGES.rentDepositDeleteAnyway : (question?.confirmLabel ?? '')}
        description={warning ? negativeDepositWarning(warning) : (question?.description ?? '')}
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
        <PageHeader description={MESSAGES.rentViewDescription} title={MESSAGES.areaPayments} />
        <p className="notice">{MESSAGES.portfolioMissingRecord}</p>
        <BackToPayments />
      </>
    );
  }

  return <Loaded contractId={contractId} key={contractId} />;
}
