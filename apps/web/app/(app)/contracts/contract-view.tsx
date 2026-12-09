'use client';

import type { Contract } from '@rent-hub/contracts';
import { LOCALE, MESSAGES, formatMoney } from '@rent-hub/localization';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import {
  AccessLevelEnum,
  ContractStatusEnum,
  RenewalStateEnum,
} from '@rent-hub/contracts';

import { ConfirmDialog } from '../../_components/confirm-dialog';
import { FormError } from '../../_components/fields';
import { PageHeader, Panel } from '../../_components/page-header';
import { useSession } from '../../_components/session';
import { RecordDocuments } from '../documents/record-documents';
import type { ApiResult } from '../../_lib/api';
import {
  cancelContract,
  confirmRenewal,
  deleteContract,
  getContract,
  recordNonRenewal,
  removeEarlyEnd,
  removeNonRenewal,
  returnContractToDraft,
  setEarlyEnd,
  signContract,
  undoRenewal,
} from '../../_lib/contracts-api';
import { useLoad, useRecordId } from '../properties/portfolio-shared';
import { PagePathEnum } from '../../_lib/paths';
import { DangerousActionEnum } from '../../_lib/text';

import {
  BackToContracts,
  ContractLoadFailure,
  DateField,
  FREQUENCY_LABELS,
  PET_LABELS,
  STATUS_LABELS,
  contractFailure,
  editContractPath,
  signerNames,
  spaceName,
  today,
  useDay,
} from './contracts-shared';

const CONFIRM_MODE = 'confirm';

const NON_RENEWAL_MODE = 'non_renewal';

const EARLY_END_MODE = 'early_end';

type Mode =
  typeof CONFIRM_MODE | typeof EARLY_END_MODE | typeof NON_RENEWAL_MODE;

type Dangerous =
  typeof DangerousActionEnum.CANCEL | typeof DangerousActionEnum.DELETE;

const KEEP_RENEWING = 'keep';

const STOP_RENEWING = 'stop';

type Day = (date: string) => string;

type Send = (request: Promise<ApiResult<Contract>>, done: string) => void;

interface Next {
  text: string;
  title: string;
}

// Says what the contract is waiting for, most pressing first.
function nextOf(contract: Contract, day: Day): Next {
  const { nonRenewal, proposed, state } = contract.renewal;

  if (contract.status === ContractStatusEnum.DRAFT) {
    return {
      text: MESSAGES.contractNextSignText,
      title: MESSAGES.contractNextSignTitle,
    };
  }

  if (contract.status === ContractStatusEnum.CANCELLED) {
    return {
      text: MESSAGES.contractNextCancelledText,
      title: MESSAGES.contractNextCancelledTitle,
    };
  }

  if (contract.status === ContractStatusEnum.ENDED_EARLY) {
    return {
      text: `${MESSAGES.contractEndedOn} ${day(contract.effectiveEndDate)}.`,
      title: MESSAGES.contractNextEndedEarlyTitle,
    };
  }

  if (state === RenewalStateEnum.UPCOMING && proposed) {
    const end =
      contract.status === ContractStatusEnum.ENDED
        ? MESSAGES.contractEndedOn
        : MESSAGES.contractEndsOn;

    const deadline = contract.noticeDeadline
      ? ` ${MESSAGES.contractNoticeBy} ${day(contract.noticeDeadline)}.`
      : '';

    return {
      text: `${end} ${day(contract.currentEndDate)}. ${MESSAGES.contractProposedPeriod} ${day(proposed.startDate)} ${MESSAGES.contractDateTo} ${day(proposed.endDate)}.${deadline}`,
      title: MESSAGES.contractNextRenewalTitle,
    };
  }

  if (state === RenewalStateEnum.NON_RENEWAL_RECORDED && nonRenewal) {
    return {
      text: `${MESSAGES.contractNoticeSentOn} ${day(nonRenewal.noticeSentDate)}. ${MESSAGES.contractEndsOn} ${day(nonRenewal.intendedEndDate)}.`,
      title: MESSAGES.contractNextNonRenewalTitle,
    };
  }

  if (contract.status === ContractStatusEnum.ENDED) {
    return {
      text: `${MESSAGES.contractEndedOn} ${day(contract.effectiveEndDate)}.`,
      title: MESSAGES.contractNextEndedTitle,
    };
  }

  if (contract.earlyEndDate !== null) {
    return {
      text: `${MESSAGES.contractEndsOn} ${day(contract.earlyEndDate)}.`,
      title: MESSAGES.contractNextEarlyEndTitle,
    };
  }

  if (today() < contract.startDate) {
    return {
      text: `${MESSAGES.contractStartsOn} ${day(contract.startDate)}.`,
      title: MESSAGES.contractNextNothingTitle,
    };
  }

  return {
    text: `${MESSAGES.contractRunsUntil} ${day(contract.currentEndDate)}.`,
    title: MESSAGES.contractNextNothingTitle,
  };
}

function money(amount: number | null): string | null {
  return amount === null ? null : formatMoney(amount, LOCALE);
}

function Details({ contract }: { contract: Contract }): ReactNode {
  const day = useDay();

  const rent = money(contract.rentAmount);

  const entries = [
    {
      label: MESSAGES.contractColumnStatus,
      value: STATUS_LABELS[contract.status],
    },
    {
      label: MESSAGES.contractPropertyLabel,
      value: contract.property.name ?? MESSAGES.contractHiddenName,
    },
    {
      label: MESSAGES.contractDetailSpace,
      value: contract.room
        ? (contract.room.name ?? MESSAGES.contractHiddenName)
        : MESSAGES.contractScopeWhole,
    },
    { label: MESSAGES.contractColumnTenants, value: signerNames(contract) },
    { label: MESSAGES.contractStartLabel, value: day(contract.startDate) },
    { label: MESSAGES.contractEndLabel, value: day(contract.endDate) },
    ...(contract.currentEndDate === contract.endDate
      ? []
      : [
          {
            label: MESSAGES.contractDetailCurrentEnd,
            value: day(contract.currentEndDate),
          },
        ]),
    ...(contract.earlyEndDate === null
      ? []
      : [
          {
            label: MESSAGES.contractDetailEarlyEnd,
            value: day(contract.earlyEndDate),
          },
        ]),
    {
      label: MESSAGES.contractDetailRent,
      value:
        rent && contract.rentFrequency
          ? `${rent} ${FREQUENCY_LABELS[contract.rentFrequency]}`
          : null,
    },
    {
      label: MESSAGES.contractDetailDeposit,
      value: money(contract.depositAmount),
    },
    {
      label: MESSAGES.contractOtherAdultsLabel,
      value:
        contract.otherAdults === null ? null : String(contract.otherAdults),
    },
    {
      label: MESSAGES.contractChildrenLabel,
      value: contract.children === null ? null : String(contract.children),
    },
    { label: MESSAGES.contractPetsLabel, value: PET_LABELS[contract.pets] },
    {
      label: MESSAGES.contractDetailRenewal,
      value:
        contract.renewalMonths === null
          ? MESSAGES.contractRenewsNo
          : `${MESSAGES.contractRenewalEvery} ${contract.renewalMonths} ${MESSAGES.contractMonths}`,
    },
    ...(contract.noticeDeadline === null
      ? []
      : [
          {
            label: MESSAGES.contractNoticeDeadlineLabel,
            value: day(contract.noticeDeadline),
          },
        ]),
  ];

  return (
    <dl className="preview">
      {entries.map((entry) => (
        <div key={entry.label}>
          <dt>{entry.label}</dt>
          <dd>{entry.value ?? MESSAGES.portfolioNotIndicated}</dd>
        </div>
      ))}
    </dl>
  );
}

function ActionForm({
  busy,
  children,
  error,
  onCancel,
  onSubmit,
  submitLabel,
  title,
}: {
  busy: boolean;
  children: ReactNode;
  error: string | null;
  onCancel: () => void;
  onSubmit: () => void;
  submitLabel: string;
  title: string;
}): ReactNode {
  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();

    onSubmit();
  };

  return (
    <Panel title={title}>
      <form className="form" noValidate onSubmit={submit}>
        <FormError message={error} />
        {children}
        <div className="form__actions">
          <button
            className="button button--primary"
            disabled={busy}
            type="submit"
          >
            {submitLabel}
          </button>
          <button
            className="button"
            disabled={busy}
            onClick={onCancel}
            type="button"
          >
            {MESSAGES.cancel}
          </button>
        </div>
      </form>
    </Panel>
  );
}

interface FormProps {
  accountId: string;
  busy: boolean;
  contract: Contract;
  error: string | null;
  onCancel: () => void;
  onInvalid: () => void;
  send: Send;
}

function ConfirmRenewalForm({
  accountId,
  busy,
  contract,
  error,
  onCancel,
  send,
}: FormProps): ReactNode {
  const day = useDay();

  const group = useId();

  const [after, setAfter] = useState(KEEP_RENEWING);

  const [noticeDeadline, setNoticeDeadline] = useState('');

  const { proposed } = contract.renewal;

  return (
    <ActionForm
      busy={busy}
      error={error}
      onCancel={onCancel}
      onSubmit={() =>
        send(
          confirmRenewal(
            accountId,
            contract.id,
            after === KEEP_RENEWING
              ? { noticeDeadline: noticeDeadline || null }
              : { noticeDeadline: null, renewalMonths: null },
          ),
          MESSAGES.contractRenewalConfirmed,
        )
      }
      submitLabel={MESSAGES.contractConfirmRenewal}
      title={MESSAGES.contractConfirmRenewal}
    >
      {proposed ? (
        <p>
          {MESSAGES.contractConfirmRenewalText} {day(proposed.startDate)}{' '}
          {MESSAGES.contractDateTo} {day(proposed.endDate)}.
        </p>
      ) : null}
      <fieldset className="choice">
        <legend className="field__label">
          {MESSAGES.contractAfterRenewalLabel}
        </legend>
        {[
          { label: MESSAGES.contractAfterRenewalKeep, value: KEEP_RENEWING },
          { label: MESSAGES.contractAfterRenewalStop, value: STOP_RENEWING },
        ].map((option) => (
          <label className="choice__option" key={option.value}>
            <input
              checked={after === option.value}
              name={group}
              onChange={() => setAfter(option.value)}
              type="radio"
              value={option.value}
            />
            {option.label}
          </label>
        ))}
      </fieldset>
      {after === KEEP_RENEWING ? (
        <DateField
          help={MESSAGES.contractNextDeadlineHelp}
          label={MESSAGES.contractNextDeadlineLabel}
          onChange={setNoticeDeadline}
          value={noticeDeadline}
        />
      ) : null}
    </ActionForm>
  );
}

function NonRenewalForm({
  accountId,
  busy,
  contract,
  error,
  onCancel,
  onInvalid,
  send,
}: FormProps): ReactNode {
  const [noticeSentDate, setNoticeSentDate] = useState(today);

  const [intendedEndDate, setIntendedEndDate] = useState(
    contract.currentEndDate,
  );

  const [isChecked, setChecked] = useState(false);

  const missing = (value: string): string | null =>
    isChecked && !value ? MESSAGES.portfolioRequired : null;

  return (
    <ActionForm
      busy={busy}
      error={error}
      onCancel={onCancel}
      onSubmit={() => {
        setChecked(true);

        if (!noticeSentDate || !intendedEndDate) {
          onInvalid();

          return;
        }

        send(
          recordNonRenewal(accountId, contract.id, {
            intendedEndDate,
            noticeSentDate,
          }),
          MESSAGES.contractNonRenewalRecorded,
        );
      }}
      submitLabel={MESSAGES.contractRecordNonRenewal}
      title={MESSAGES.contractRecordNonRenewal}
    >
      <p>{MESSAGES.contractNonRenewalText}</p>
      <DateField
        error={missing(noticeSentDate)}
        label={MESSAGES.contractNoticeSentLabel}
        onChange={setNoticeSentDate}
        value={noticeSentDate}
      />
      <DateField
        error={missing(intendedEndDate)}
        help={MESSAGES.contractIntendedEndHelp}
        label={MESSAGES.contractIntendedEndLabel}
        onChange={setIntendedEndDate}
        value={intendedEndDate}
      />
    </ActionForm>
  );
}

function EarlyEndForm({
  accountId,
  busy,
  contract,
  error,
  onCancel,
  onInvalid,
  send,
}: FormProps): ReactNode {
  const day = useDay();

  const [date, setDate] = useState('');

  const [isChecked, setChecked] = useState(false);

  return (
    <ActionForm
      busy={busy}
      error={error}
      onCancel={onCancel}
      onSubmit={() => {
        setChecked(true);

        if (!date) {
          onInvalid();

          return;
        }

        send(
          setEarlyEnd(accountId, contract.id, date),
          MESSAGES.contractEarlyEndRecorded,
        );
      }}
      submitLabel={MESSAGES.contractRecordEarlyEnd}
      title={MESSAGES.contractRecordEarlyEnd}
    >
      <p>{MESSAGES.contractEarlyEndText}</p>
      <DateField
        error={isChecked && !date ? MESSAGES.portfolioRequired : null}
        help={`${MESSAGES.contractEarlyEndHelp} ${day(contract.currentEndDate)}.`}
        label={MESSAGES.contractEarlyEndLabel}
        onChange={setDate}
        value={date}
      />
    </ActionForm>
  );
}

const FORMS = {
  [CONFIRM_MODE]: ConfirmRenewalForm,
  [EARLY_END_MODE]: EarlyEndForm,
  [NON_RENEWAL_MODE]: NonRenewalForm,
};

function Loaded({ contractId }: { contractId: string }): ReactNode {
  const { account } = useSession();

  const router = useRouter();

  const day = useDay();

  const nextId = useId();

  const { retry, setData, state } = useLoad(`${account.id}:${contractId}`, () =>
    getContract(account.id, contractId),
  );

  const [mode, setMode] = useState<Mode | null>(null);

  const [dangerous, setDangerous] = useState<Dangerous | null>(null);

  const [error, setError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);

  const [status, setStatus] = useState('');

  if (state.status !== 'ready') {
    return (
      <>
        <PageHeader
          description={MESSAGES.contractViewDescription}
          title={MESSAGES.areaContracts}
        />
        <Panel title={MESSAGES.contractDetailsTitle}>
          {state.status === 'loading' ? (
            <p role="status">{MESSAGES.loading}</p>
          ) : (
            <ContractLoadFailure failure={state.failure} onRetry={retry} />
          )}
        </Panel>
        <BackToContracts />
      </>
    );
  }

  const contract = state.data;

  const isEditor = account.access.contracts === AccessLevelEnum.EDITOR;

  const isDraft = contract.status === ContractStatusEnum.DRAFT;

  const isCancelled = contract.status === ContractStatusEnum.CANCELLED;

  // "Ended" and "ended early" are signed contracts whose dates have passed.
  const isSigned = !isDraft && !isCancelled;

  const isRenewalOpen =
    isSigned &&
    contract.renewal.state === RenewalStateEnum.UPCOMING &&
    contract.renewal.proposed !== null;

  const hasNonRenewal =
    contract.renewal.state === RenewalStateEnum.NON_RENEWAL_RECORDED;

  const hasEarlyEnd = contract.earlyEndDate !== null;

  const hasEvents = hasEarlyEnd || hasNonRenewal || contract.periods.length > 0;

  const next = nextOf(contract, day);

  const begin = (): void => {
    setError(null);

    setStatus('');
  };

  const stop = (): void => {
    setMode(null);

    setDangerous(null);

    setError(null);
  };

  const send: Send = (request, done) => {
    setBusy(true);

    setError(null);

    void request.then((result) => {
      setBusy(false);

      if (!result.ok) {
        setError(contractFailure(result, day));

        return;
      }

      setData(result.data);

      setMode(null);

      setDangerous(null);

      setStatus(done);
    });
  };

  const remove = (): void => {
    setBusy(true);

    setError(null);

    void deleteContract(account.id, contractId).then((result) => {
      if (result.ok) {
        router.push(PagePathEnum.CONTRACTS);

        return;
      }

      setBusy(false);

      setError(contractFailure(result, day));
    });
  };

  const open = (target: Mode) => () => {
    begin();

    setMode(target);
  };

  const ask = (target: Dangerous) => () => {
    begin();

    setDangerous(target);
  };

  const direct = (
    request: () => Promise<ApiResult<Contract>>,
    done: string,
  ) => {
    return () => {
      begin();

      send(request(), done);
    };
  };

  const Form = mode === null ? null : FORMS[mode];

  const isIdle = mode === null && dangerous === null;

  const others: { danger?: boolean; label: string; run: () => void }[] = [
    ...(contract.status === ContractStatusEnum.SIGNED && !hasEarlyEnd
      ? [
          {
            label: MESSAGES.contractRecordEarlyEnd,
            run: open(EARLY_END_MODE),
          },
        ]
      : []),
    ...(isSigned && hasEarlyEnd
      ? [
          {
            label: MESSAGES.contractRemoveEarlyEnd,
            run: direct(
              () => removeEarlyEnd(account.id, contractId),
              MESSAGES.contractEarlyEndRemoved,
            ),
          },
        ]
      : []),
    ...(isSigned && hasNonRenewal
      ? [
          {
            label: MESSAGES.contractRemoveNonRenewal,
            run: direct(
              () => removeNonRenewal(account.id, contractId),
              MESSAGES.contractNonRenewalRemoved,
            ),
          },
        ]
      : []),
    ...(isSigned &&
    contract.periods.length > 0 &&
    !hasEarlyEnd &&
    !hasNonRenewal
      ? [
          {
            label: MESSAGES.contractUndoRenewal,
            run: direct(
              () => undoRenewal(account.id, contractId),
              MESSAGES.contractRenewalUndone,
            ),
          },
        ]
      : []),
    ...(isSigned && !hasEvents
      ? [
          {
            label: MESSAGES.contractReturnToDraft,
            run: direct(
              () => returnContractToDraft(account.id, contractId),
              MESSAGES.contractReturnedToDraft,
            ),
          },
        ]
      : []),
    ...(isSigned && today() < contract.startDate
      ? [
          {
            danger: true,
            label: MESSAGES.contractCancel,
            run: ask(DangerousActionEnum.CANCEL),
          },
        ]
      : []),
    ...(isSigned
      ? []
      : [
          {
            danger: true,
            label: isDraft
              ? MESSAGES.contractDeleteDraft
              : MESSAGES.contractDelete,
            run: ask(DangerousActionEnum.DELETE),
          },
        ]),
  ];

  return (
    <>
      <PageHeader
        description={MESSAGES.contractViewDescription}
        title={spaceName(contract)}
      />
      <p className="form__status" role="status">
        {status}
      </p>
      {isIdle && error ? (
        <p className="notice notice--danger" role="alert">
          {error}
        </p>
      ) : null}
      <section aria-labelledby={nextId} className="next">
        <h2 className="panel__title" id={nextId}>
          {next.title}
        </h2>
        <p>{next.text}</p>
        {isEditor && isDraft ? (
          <div className="form__actions">
            <button
              className="button button--primary"
              disabled={busy}
              onClick={direct(
                () => signContract(account.id, contractId),
                MESSAGES.contractSigned,
              )}
              type="button"
            >
              {MESSAGES.contractSign}
            </button>
            <Link className="button" href={editContractPath(contractId)}>
              {MESSAGES.contractEditData}
            </Link>
          </div>
        ) : null}
        {isEditor && isRenewalOpen && mode === null ? (
          <div className="form__actions">
            <button
              className="button button--primary"
              disabled={busy}
              onClick={open(CONFIRM_MODE)}
              type="button"
            >
              {MESSAGES.contractConfirmRenewal}
            </button>
            <button
              className="button"
              disabled={busy}
              onClick={open(NON_RENEWAL_MODE)}
              type="button"
            >
              {MESSAGES.contractRecordNonRenewal}
            </button>
          </div>
        ) : null}
      </section>
      {Form ? (
        <Form
          accountId={account.id}
          busy={busy}
          contract={contract}
          error={error}
          key={mode}
          onCancel={stop}
          onInvalid={() => setError(MESSAGES.portfolioFieldsInvalid)}
          send={send}
        />
      ) : null}
      <Panel title={MESSAGES.contractDetailsTitle}>
        <Details contract={contract} />
        {isEditor && contract.status === ContractStatusEnum.SIGNED ? (
          <div className="form__actions">
            <Link className="button" href={editContractPath(contractId)}>
              {MESSAGES.contractEditOpen}
            </Link>
          </div>
        ) : null}
      </Panel>
      {contract.periods.length > 0 ? (
        <Panel title={MESSAGES.contractPeriodsTitle}>
          <ul>
            {contract.periods.map((period) => (
              <li key={period.sequence}>
                {day(period.startDate)} {MESSAGES.contractDateTo}{' '}
                {day(period.endDate)}
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
      {isEditor && others.length > 0 ? (
        <Panel
          description={MESSAGES.contractOtherActionsDescription}
          title={MESSAGES.contractOtherActionsTitle}
        >
          <div className="form__actions">
            {others.map((action) => (
              <button
                className={action.danger ? 'button button--danger' : 'button'}
                disabled={busy}
                key={action.label}
                onClick={action.run}
                type="button"
              >
                {action.label}
              </button>
            ))}
          </div>
        </Panel>
      ) : null}
      <RecordDocuments
        record={{ recordId: contractId, recordType: 'contract' }}
      />
      <BackToContracts />
      <ConfirmDialog
        busy={busy}
        confirmLabel={
          dangerous === DangerousActionEnum.CANCEL
            ? MESSAGES.contractCancel
            : MESSAGES.contractDelete
        }
        description={
          dangerous === DangerousActionEnum.CANCEL
            ? MESSAGES.contractCancelConfirm
            : MESSAGES.contractDeleteConfirm
        }
        error={dangerous === null ? null : error}
        onCancel={stop}
        onConfirm={
          dangerous === DangerousActionEnum.CANCEL
            ? () =>
                send(
                  cancelContract(account.id, contractId),
                  MESSAGES.contractCancelled,
                )
            : remove
        }
        open={dangerous !== null}
        title={
          dangerous === DangerousActionEnum.CANCEL
            ? MESSAGES.contractCancel
            : MESSAGES.contractDelete
        }
      />
    </>
  );
}

export function ContractView(): ReactNode {
  const contractId = useRecordId();

  if (!contractId) {
    return (
      <>
        <PageHeader
          description={MESSAGES.contractViewDescription}
          title={MESSAGES.areaContracts}
        />
        <p className="notice">{MESSAGES.portfolioMissingRecord}</p>
        <BackToContracts />
      </>
    );
  }

  return <Loaded contractId={contractId} key={contractId} />;
}
