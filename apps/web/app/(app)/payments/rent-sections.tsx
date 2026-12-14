'use client';

import type {
  DatePeriod,
  DepositMovement,
  ExpectedRent,
  RentChange,
  RentChangeStatus,
  RentHistoryAction,
  RentHistoryEntry,
  RentHistorySubject,
  RentLedger,
  RentReceipt,
  RentReduction,
} from '@rent-hub/contracts';
import { MESSAGES, formatDate } from '@rent-hub/localization';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { RentChangeStatusEnum, RentStatusEnum } from '@rent-hub/contracts';

import { Panel, useSession } from '../../_components';
import { SeparatorEnum, getRentHistory } from '../../_lib';
import { useDay } from '../contracts';
import { LetterRows, LettersFailure, rentChangeLetter } from '../documents';
import type { LoadedLetters } from '../documents';
import { LoadPending, useLoad } from '../properties';

import {
  DEPOSIT_KIND_LABELS,
  METHOD_LABELS,
  RentLoadFailure,
  money,
  periodLabel,
  rentLabel,
  rentSentence,
} from './rent-shared';
import type { Day } from './rent-shared';

const CHANGE_STATUS_LABELS: Record<RentChangeStatus, string> = {
  applied: MESSAGES.rentChangeStatusApplied,
  cancelled: MESSAGES.rentChangeStatusCancelled,
  proposed: MESSAGES.rentChangeStatusProposed,
};

const SUBJECT_LABELS: Record<RentHistorySubject, string> = {
  deposit_movement: MESSAGES.rentHistoryDeposit,
  expected_rent: MESSAGES.rentHistoryRent,
  rent_allocation: MESSAGES.rentHistoryAllocation,
  rent_receipt: MESSAGES.rentHistoryReceipt,
  rent_reduction: MESSAGES.rentHistoryReduction,
};

const ACTION_LABELS: Record<RentHistoryAction, string> = {
  added: MESSAGES.rentHistoryAdded,
  changed: MESSAGES.rentHistoryChanged,
  removed: MESSAGES.rentHistoryRemoved,
};

// What the page can be asked to do from a list. The page decides how: a form, a question, or at once.
export interface SectionActions {
  addDeposit: () => void;
  addEntry: () => void;
  addReduction: (rent: ExpectedRent) => void;
  applyChange: (change: RentChange) => void;
  cancelChange: (change: RentChange) => void;
  changeEntry: (rent: ExpectedRent) => void;
  changeReceipt: (receipt: RentReceipt) => void;
  clearReceipt: (receipt: RentReceipt) => void;
  deleteEntry: (rent: ExpectedRent) => void;
  deleteMovement: (movement: DepositMovement) => void;
  deleteReceipt: (receipt: RentReceipt) => void;
  deleteReduction: (reduction: RentReduction) => void;
  proposeChange: () => void;
  reenable: (period: DatePeriod) => void;
}

interface SectionProps {
  actions: SectionActions;
  busy: boolean;
  canEdit: boolean;
  ledger: RentLedger;
}

interface RowAction {
  danger?: boolean;
  label: string;
  run: () => void;
}

function Actions({ busy, items }: { busy: boolean; items: RowAction[] }): ReactNode {
  return items.length > 0 ? (
    <div className="form__actions">
      {items.map((item) => (
        <button
          className={item.danger ? 'button button--danger' : 'button'}
          disabled={busy}
          key={item.label}
          onClick={item.run}
          type="button"
        >
          {item.label}
        </button>
      ))}
    </div>
  ) : null;
}

// Unpaid rents first, the oldest at the top; then the paid ones, the most recent at the top.
function inReadingOrder(rents: readonly ExpectedRent[]): ExpectedRent[] {
  const unpaid = rents
    .filter((rent) => rent.status !== RentStatusEnum.SETTLED)
    .sort((first, second) => first.dueDate.localeCompare(second.dueDate));

  const paid = rents
    .filter((rent) => rent.status === RentStatusEnum.SETTLED)
    .sort((first, second) => second.periodStart.localeCompare(first.periodStart));

  return [...unpaid, ...paid];
}

function EntryDetails({
  actions,
  busy,
  canEdit,
  day,
  ledger,
  rent,
}: SectionProps & { day: Day; rent: ExpectedRent }): ReactNode {
  const receivedOn = (receiptId: string): string => {
    const receipt = ledger.receipts.find((candidate) => candidate.id === receiptId);

    return receipt ? day(receipt.receivedDate) : MESSAGES.portfolioNotIndicated;
  };

  return (
    <>
      <dl className="preview">
        <div>
          <dt>{MESSAGES.rentEntryAmountLabel}</dt>
          <dd>{money(rent.amount)}</dd>
        </div>
        <div>
          <dt>{MESSAGES.rentEntryDueLabel}</dt>
          <dd>{day(rent.dueDate)}</dd>
        </div>
        <div>
          <dt>{MESSAGES.rentEntryPeriodLabel}</dt>
          <dd>
            {day(rent.periodStart)} {MESSAGES.contractDateTo} {day(rent.periodEnd)}
          </dd>
        </div>
        {rent.note ? (
          <div>
            <dt>{MESSAGES.rentNoteLabel}</dt>
            <dd>{rent.note}</dd>
          </div>
        ) : null}
      </dl>
      {rent.allocations.length > 0 ? (
        <ul>
          {rent.allocations.map((allocation) => (
            <li key={allocation.receiptId}>
              {MESSAGES.rentEntryReceivedOn} {receivedOn(allocation.receiptId)}:{' '}
              {money(allocation.amount)}
            </li>
          ))}
        </ul>
      ) : null}
      {rent.reductions.map((reduction) => (
        <div className="records__row" key={reduction.id}>
          <p>
            {MESSAGES.rentReductionOf} {money(reduction.amount)}: {reduction.explanation}
          </p>
          {canEdit ? (
            <button
              className="button"
              disabled={busy}
              onClick={() => actions.deleteReduction(reduction)}
              type="button"
            >
              {MESSAGES.rentReductionRemove}
            </button>
          ) : null}
        </div>
      ))}
      {canEdit ? (
        <Actions
          busy={busy}
          items={[
            {
              label: MESSAGES.rentEntryChange,
              run: () => actions.changeEntry(rent),
            },
            ...(rent.remainingAmount > 0
              ? [
                  {
                    label: MESSAGES.rentReductionAdd,
                    run: () => actions.addReduction(rent),
                  },
                ]
              : []),
            {
              danger: true,
              label: MESSAGES.rentEntryDelete,
              run: () => actions.deleteEntry(rent),
            },
          ]}
        />
      ) : null}
    </>
  );
}

export function RentEntries(props: SectionProps): ReactNode {
  const day = useDay();

  const [openId, setOpenId] = useState<string | null>(null);

  const { ledger } = props;

  const { summary } = ledger;

  return (
    <Panel
      description={`${MESSAGES.rentSummaryOverdue} ${money(summary.overdueAmount)} · ${MESSAGES.rentSummaryOutstanding} ${money(summary.outstandingAmount)} · ${MESSAGES.rentSummaryReceived} ${money(summary.receivedAmount)}`}
      title={MESSAGES.rentEntriesTitle}
    >
      {ledger.expectedRents.length === 0 ? (
        <p className="notice">{MESSAGES.rentEntriesEmpty}</p>
      ) : (
        <ul className="records">
          {inReadingOrder(ledger.expectedRents).map((rent) => {
            const label = rentLabel(rent, day);

            const isOpen = openId === rent.id;

            return (
              <li className="records__item" key={rent.id}>
                <div className="records__row">
                  <div>
                    <p className="records__title">{label}</p>
                    <p
                      className={
                        rent.status === RentStatusEnum.OVERDUE
                          ? 'records__text records__text--late'
                          : 'records__text'
                      }
                    >
                      {rentSentence(rent, day)}
                    </p>
                  </div>
                  <button
                    aria-expanded={isOpen}
                    aria-label={`${isOpen ? MESSAGES.rentEntryHide : MESSAGES.rentEntryShow} ${label}`}
                    className="button"
                    onClick={() => setOpenId(isOpen ? null : rent.id)}
                    type="button"
                  >
                    {isOpen ? MESSAGES.rentEntryHide : MESSAGES.rentEntryShow}
                  </button>
                </div>
                {isOpen ? <EntryDetails {...props} day={day} rent={rent} /> : null}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

function receiptText(receipt: RentReceipt, ledger: RentLedger, day: Day): string {
  const rents = receipt.allocations
    .map((allocation) => {
      const rent = ledger.expectedRents.find(
        (candidate) => candidate.id === allocation.expectedRentId,
      );

      return rent
        ? `${rentLabel(rent, day)} (${money(allocation.amount)})`
        : money(allocation.amount);
    })
    .join(SeparatorEnum.LIST);

  const method = receipt.method ? `${METHOD_LABELS[receipt.method]}. ` : '';

  const paid = rents === '' ? '' : `${MESSAGES.rentReceiptPays} ${rents}. `;

  const left =
    receipt.unallocatedAmount > 0
      ? `${MESSAGES.rentReceiptUnallocated} ${money(receipt.unallocatedAmount)}.`
      : '';

  return `${method}${paid}${left}`.trim();
}

export function RentReceipts({ actions, busy, canEdit, ledger }: SectionProps): ReactNode {
  const day = useDay();

  return (
    <Panel
      description={
        ledger.summary.creditAmount > 0
          ? `${MESSAGES.rentCreditText} ${money(ledger.summary.creditAmount)}.`
          : undefined
      }
      title={MESSAGES.rentReceiptsTitle}
    >
      {ledger.receipts.length === 0 ? (
        <p className="notice">{MESSAGES.rentReceiptsEmpty}</p>
      ) : (
        <ul className="records">
          {ledger.receipts.map((receipt) => (
            <li className="records__item" key={receipt.id}>
              <div>
                <p className="records__title">
                  {day(receipt.receivedDate)}: {money(receipt.amount)}
                </p>
                <p className="records__text">{receiptText(receipt, ledger, day)}</p>
                {receipt.note ? <p className="records__text">{receipt.note}</p> : null}
              </div>
              {canEdit ? (
                <Actions
                  busy={busy}
                  items={[
                    {
                      label: MESSAGES.rentReceiptChange,
                      run: () => actions.changeReceipt(receipt),
                    },
                    ...(receipt.allocations.length > 0
                      ? [
                          {
                            label: MESSAGES.rentReceiptClear,
                            run: () => actions.clearReceipt(receipt),
                          },
                        ]
                      : [
                          {
                            danger: true,
                            label: MESSAGES.rentReceiptDelete,
                            run: () => actions.deleteReceipt(receipt),
                          },
                        ]),
                  ]}
                />
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function RentDeposit({ actions, busy, canEdit, ledger }: SectionProps): ReactNode {
  const day = useDay();

  const { deposit } = ledger;

  return (
    <Panel description={MESSAGES.rentDepositDisclaimer} title={MESSAGES.contractDepositLabel}>
      <dl className="preview">
        <div>
          <dt>{MESSAGES.rentDepositAgreed}</dt>
          <dd>
            {deposit.agreedAmount === null
              ? MESSAGES.portfolioNotIndicated
              : money(deposit.agreedAmount)}
          </dd>
        </div>
        <div>
          <dt>{MESSAGES.rentDepositReceived}</dt>
          <dd>{money(deposit.receivedAmount)}</dd>
        </div>
        <div>
          <dt>{MESSAGES.rentDepositReturned}</dt>
          <dd>{money(deposit.returnedAmount)}</dd>
        </div>
        <div>
          <dt>{MESSAGES.rentDepositDeducted}</dt>
          <dd>{money(deposit.deductedAmount)}</dd>
        </div>
        <div>
          <dt>{MESSAGES.rentDepositBalance}</dt>
          <dd>{money(deposit.balance)}</dd>
        </div>
      </dl>
      {deposit.movements.length > 0 ? (
        <ul className="records">
          {deposit.movements.map((movement) => (
            <li className="records__item" key={movement.id}>
              <div className="records__row">
                <div>
                  <p className="records__title">
                    {day(movement.date)}: {DEPOSIT_KIND_LABELS[movement.kind]},{' '}
                    {money(movement.amount)}
                  </p>
                  {movement.explanation ? (
                    <p className="records__text">{movement.explanation}</p>
                  ) : null}
                </div>
                {canEdit ? (
                  <button
                    aria-label={`${MESSAGES.rentDepositDelete} ${day(movement.date)}`}
                    className="button button--danger"
                    disabled={busy}
                    onClick={() => actions.deleteMovement(movement)}
                    type="button"
                  >
                    {MESSAGES.rentDepositDelete}
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {canEdit ? (
        <Actions
          busy={busy}
          items={[{ label: MESSAGES.rentDepositAdd, run: actions.addDeposit }]}
        />
      ) : null}
    </Panel>
  );
}

export function RentChanges({
  actions,
  busy,
  canEdit,
  ledger,
  letters,
  onDownloaded,
  onFailed,
}: SectionProps & {
  letters: LoadedLetters;
  onDownloaded: () => void;
  onFailed: (message: string) => void;
}): ReactNode {
  const day = useDay();

  return (
    <Panel description={MESSAGES.rentChangesDescription} title={MESSAGES.rentChangesTitle}>
      <LettersFailure letters={letters} />
      {ledger.rentChanges.length > 0 ? (
        <ul className="records">
          {ledger.rentChanges.map((change) => (
            <li className="records__item" key={change.id}>
              <div>
                <p className="records__title">
                  {money(change.newAmount)} {MESSAGES.rentChangeStarting}{' '}
                  {day(change.effectiveDate)}{' '}
                  <span className="badge">{CHANGE_STATUS_LABELS[change.status]}</span>
                </p>
                {change.noticeSentDate ? (
                  <p className="records__text">
                    {MESSAGES.rentChangeNoticeSent} {day(change.noticeSentDate)}.
                  </p>
                ) : null}
                {change.note ? <p className="records__text">{change.note}</p> : null}
              </div>
              <LetterRows
                about={`${money(change.newAmount)} ${MESSAGES.rentChangeStarting} ${day(change.effectiveDate)}`}
                contractId={ledger.contract.id}
                isOffered={change.status !== RentChangeStatusEnum.CANCELLED}
                letter={rentChangeLetter(change.id)}
                letters={letters}
                onDownloaded={onDownloaded}
                onFailed={onFailed}
              />
              {canEdit && change.status === RentChangeStatusEnum.PROPOSED ? (
                <Actions
                  busy={busy}
                  items={[
                    {
                      label: MESSAGES.rentChangeReview,
                      run: () => actions.applyChange(change),
                    },
                    {
                      danger: true,
                      label: MESSAGES.rentChangeCancel,
                      run: () => actions.cancelChange(change),
                    },
                  ]}
                />
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {canEdit ? (
        <Actions
          busy={busy}
          items={[{ label: MESSAGES.rentChangePropose, run: actions.proposeChange }]}
        />
      ) : null}
    </Panel>
  );
}

// Periods whose rent was deleted: a new rent for them is refused until the landlord decides.
export function RentHeldPeriods({ actions, busy, canEdit, ledger }: SectionProps): ReactNode {
  const day = useDay();

  if (ledger.deletedPeriods.length === 0 && ledger.suppressedPeriods.length === 0) {
    return null;
  }

  return (
    <Panel description={MESSAGES.rentHeldDescription} title={MESSAGES.rentHeldTitle}>
      <ul className="records">
        {ledger.deletedPeriods.map((period) => (
          <li className="records__item" key={period.expectedRentId}>
            <p className="records__title">{periodLabel(period.startDate, period.endDate, day)}</p>
            <p className="records__text">{MESSAGES.rentHeldDeleted}</p>
          </li>
        ))}
        {ledger.suppressedPeriods.map((period) => {
          const label = periodLabel(period.startDate, period.endDate, day);

          return (
            <li className="records__item" key={period.startDate}>
              <div className="records__row">
                <div>
                  <p className="records__title">{label}</p>
                  <p className="records__text">{MESSAGES.rentHeldSuppressed}</p>
                </div>
                {canEdit ? (
                  <button
                    aria-label={`${MESSAGES.rentHeldReenable} ${label}`}
                    className="button"
                    disabled={busy}
                    onClick={() => actions.reenable(period)}
                    type="button"
                  >
                    {MESSAGES.rentHeldReenable}
                  </button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function historyAmounts(entry: RentHistoryEntry): string {
  const { amountAfter, amountBefore } = entry;

  if (amountBefore !== null && amountAfter !== null) {
    return amountBefore === amountAfter
      ? ` (${money(amountAfter)})`
      : ` (${money(amountBefore)} → ${money(amountAfter)})`;
  }

  const amount = amountAfter ?? amountBefore;

  return amount === null ? '' : ` (${money(amount)})`;
}

// Loaded only when asked for. A new version is loaded after each change of the records.
export function RentHistory({
  accountId,
  contractId,
  version,
}: {
  accountId: string;
  contractId: string;
  version: number;
}): ReactNode {
  const { preferences } = useSession();

  const { retry, state } = useLoad(`${contractId}:${String(version)}`, () =>
    getRentHistory(accountId, contractId),
  );

  if (state.status !== 'ready') {
    return <LoadPending failure={RentLoadFailure} onRetry={retry} state={state} />;
  }

  if (state.data.length === 0) {
    return <p className="notice">{MESSAGES.rentHistoryEmpty}</p>;
  }

  return (
    <ul>
      {state.data.map((entry) => (
        <li key={entry.id}>
          {formatDate(new Date(entry.occurredAt), {
            dateFormat: preferences.dateFormat,
            timeZone: preferences.timeZone,
          })}
          : {SUBJECT_LABELS[entry.subjectType]}, {ACTION_LABELS[entry.action]}
          {historyAmounts(entry)}
        </li>
      ))}
    </ul>
  );
}
