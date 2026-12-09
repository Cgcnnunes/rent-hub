'use client';

import {
  AccessLevelEnum,
  CONTRACT_SIGNERS_MAXIMUM,
  ContractStatusEnum,
  OCCUPANTS_MAXIMUM,
  PET_ANSWERS,
  PetAnswerEnum,
  RENEWAL_MONTHS_MAXIMUM,
  RENT_FREQUENCIES,
} from '@rent-hub/contracts';
import type {
  Contract,
  ContractFields,
  ContractRequest,
  PetAnswer,
  Property,
  RentFrequency,
  Tenant,
} from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';

import { FormError } from '../../_components/fields';
import { PageHeader } from '../../_components/page-header';
import { useSession } from '../../_components/session';
import type { ApiResult } from '../../_lib/api';
import {
  createContract,
  getContract,
  listContracts,
  updateContract,
} from '../../_lib/contracts-api';
import {
  addPropertyTenant,
  getProperty,
  listProperties,
  listTenants,
} from '../../_lib/portfolio-api';
import {
  TextField,
  portfolioFailure,
  useLoad,
  useRecordId,
} from '../properties/portfolio-shared';
import {
  EMPTY_TENANT,
  TenantInputs,
  checkTenant,
  serverTenantProblems,
  toTenantFields,
} from '../properties/tenant-fields';
import type { TenantProblems } from '../properties/tenant-fields';
import { PagePathEnum } from '../../_lib/paths';

import {
  BackToContracts,
  ContractLoadFailure,
  DateField,
  FREQUENCY_LABELS,
  PET_LABELS,
  byName,
  contractFailure,
  fromCents,
  isMoney,
  reservedPeriod,
  toCents,
  useDay,
  viewContractPath,
} from './contracts-shared';

const SPACE_STEP = 'space';

const DATES_STEP = 'dates';

const SIGNERS_STEP = 'signers';

const RENT_STEP = 'rent';

const HOUSEHOLD_STEP = 'household';

const RENEWAL_STEP = 'renewal';

type Step =
  | typeof DATES_STEP
  | typeof HOUSEHOLD_STEP
  | typeof RENEWAL_STEP
  | typeof RENT_STEP
  | typeof SIGNERS_STEP
  | typeof SPACE_STEP;

const DRAFT_STEPS: Step[] = [
  SPACE_STEP,
  DATES_STEP,
  SIGNERS_STEP,
  RENT_STEP,
  HOUSEHOLD_STEP,
  RENEWAL_STEP,
];

// A signed contract keeps its space, dates, signers and rent; only these two steps stay open.
const SIGNED_STEPS: Step[] = [HOUSEHOLD_STEP, RENEWAL_STEP];

const STEP_TITLES: Record<Step, string> = {
  dates: MESSAGES.contractStepDates,
  household: MESSAGES.contractStepHousehold,
  renewal: MESSAGES.contractStepRenewal,
  rent: MESSAGES.contractStepRent,
  signers: MESSAGES.contractStepSigners,
  space: MESSAGES.contractStepSpace,
};

const FIELD_STEPS: Record<string, Step> = {
  children: HOUSEHOLD_STEP,
  depositAmount: RENT_STEP,
  endDate: DATES_STEP,
  noticeDeadline: RENEWAL_STEP,
  otherAdults: HOUSEHOLD_STEP,
  pets: HOUSEHOLD_STEP,
  propertyId: SPACE_STEP,
  renewalMonths: RENEWAL_STEP,
  rentAmount: RENT_STEP,
  rentFrequency: RENT_STEP,
  roomId: SPACE_STEP,
  startDate: DATES_STEP,
  tenantIds: SIGNERS_STEP,
};

const WHOLE_SCOPE = 'whole';

const ROOM_SCOPE = 'room';

const DEFAULT_FREQUENCY: RentFrequency = 'monthly';

const DEFAULT_PETS: PetAnswer = 'unknown';

const WHOLE_NUMBER_PATTERN = /^[0-9]{1,3}$/;

const MONEY_MAXIMUM_LENGTH = 10;

const NOT_FOUND = -1;

interface Draft {
  children: string;
  depositAmount: string;
  endDate: string;
  noticeDeadline: string;
  otherAdults: string;
  pets: PetAnswer;
  propertyId: string;
  renewalMonths: string;
  renews: typeof PetAnswerEnum.NO | typeof PetAnswerEnum.YES;
  rentAmount: string;
  rentFrequency: RentFrequency;
  roomId: string;
  scope: typeof ROOM_SCOPE | typeof WHOLE_SCOPE;
  startDate: string;
  tenantIds: string[];
}

type Problems = Partial<Record<string, string>>;

type Change = (changes: Partial<Draft>) => void;

interface StepProps {
  change: Change;
  draft: Draft;
  problems: Problems;
}

interface Lists {
  properties: Property[];
  tenants: Tenant[];
}

const EMPTY: Draft = {
  children: '',
  depositAmount: '',
  endDate: '',
  noticeDeadline: '',
  otherAdults: '',
  pets: DEFAULT_PETS,
  propertyId: '',
  renewalMonths: '',
  renews: PetAnswerEnum.NO,
  rentAmount: '',
  rentFrequency: DEFAULT_FREQUENCY,
  roomId: '',
  scope: WHOLE_SCOPE,
  startDate: '',
  tenantIds: [],
};

function text(value: number | null): string {
  return value === null ? '' : String(value);
}

function toDraft(contract: Contract): Draft {
  return {
    children: text(contract.children),
    depositAmount: fromCents(contract.depositAmount),
    endDate: contract.endDate,
    noticeDeadline: contract.noticeDeadline ?? '',
    otherAdults: text(contract.otherAdults),
    pets: contract.pets,
    propertyId: contract.property.id,
    renewalMonths: text(contract.renewalMonths),
    renews:
      contract.renewalMonths === null ? PetAnswerEnum.NO : PetAnswerEnum.YES,
    rentAmount: fromCents(contract.rentAmount),
    rentFrequency: contract.rentFrequency ?? DEFAULT_FREQUENCY,
    roomId: contract.room?.id ?? '',
    scope: contract.room ? ROOM_SCOPE : WHOLE_SCOPE,
    startDate: contract.startDate,
    tenantIds: contract.signers.map((signer) => signer.id),
  };
}

function count(value: string): number | null {
  const trimmed = value.trim();

  return trimmed.length > 0 ? Number(trimmed) : null;
}

function amount(value: string): number | null {
  const trimmed = value.trim();

  return trimmed.length > 0 ? toCents(trimmed) : null;
}

function isCount(value: string, minimum: number, maximum: number): boolean {
  const trimmed = value.trim();

  return (
    WHOLE_NUMBER_PATTERN.test(trimmed) &&
    Number(trimmed) >= minimum &&
    Number(trimmed) <= maximum
  );
}

// The fields a signed contract still accepts.
function toOpenFields(draft: Draft): ContractRequest {
  const renews = draft.renews === PetAnswerEnum.YES;

  return {
    children: count(draft.children),
    noticeDeadline:
      renews && draft.noticeDeadline ? draft.noticeDeadline : null,
    otherAdults: count(draft.otherAdults),
    pets: draft.pets,
    renewalMonths: renews ? count(draft.renewalMonths) : null,
  };
}

function toFields(draft: Draft): ContractFields {
  const rentAmount = amount(draft.rentAmount);

  const renews = draft.renews === PetAnswerEnum.YES;

  return {
    children: count(draft.children),
    depositAmount: amount(draft.depositAmount),
    endDate: draft.endDate,
    noticeDeadline:
      renews && draft.noticeDeadline ? draft.noticeDeadline : null,
    otherAdults: count(draft.otherAdults),
    pets: draft.pets,
    propertyId: draft.propertyId,
    renewalMonths: renews ? count(draft.renewalMonths) : null,
    rentAmount,
    rentFrequency: rentAmount === null ? null : draft.rentFrequency,
    roomId: draft.scope === ROOM_SCOPE ? draft.roomId : null,
    startDate: draft.startDate,
    tenantIds: draft.tenantIds,
  };
}

function check(step: Step, draft: Draft): Problems {
  const problems: Problems = {};

  if (step === SPACE_STEP) {
    if (!draft.propertyId) problems.propertyId = MESSAGES.portfolioRequired;

    if (draft.scope === ROOM_SCOPE && !draft.roomId) {
      problems.roomId = MESSAGES.portfolioRequired;
    }
  }

  if (step === DATES_STEP) {
    if (!draft.startDate) problems.startDate = MESSAGES.portfolioRequired;

    if (!draft.endDate) problems.endDate = MESSAGES.portfolioRequired;

    if (draft.startDate && draft.endDate && draft.endDate < draft.startDate) {
      problems.endDate = MESSAGES.contractEndBeforeStart;
    }
  }

  if (step === SIGNERS_STEP) {
    if (draft.tenantIds.length === 0) {
      problems.tenantIds = MESSAGES.contractSignersRequired;
    }

    if (draft.tenantIds.length > CONTRACT_SIGNERS_MAXIMUM) {
      problems.tenantIds = MESSAGES.contractSignersTooMany;
    }
  }

  if (step === RENT_STEP) {
    for (const field of ['rentAmount', 'depositAmount'] as const) {
      const value = draft[field].trim();

      if (value.length > 0 && !isMoney(value)) {
        problems[field] = MESSAGES.contractInvalidAmount;
      }
    }
  }

  if (step === HOUSEHOLD_STEP) {
    for (const field of ['otherAdults', 'children'] as const) {
      const value = draft[field].trim();

      if (value.length > 0 && !isCount(value, 0, OCCUPANTS_MAXIMUM)) {
        problems[field] = MESSAGES.contractInvalidCount;
      }
    }
  }

  if (step === RENEWAL_STEP && draft.renews === PetAnswerEnum.YES) {
    if (!isCount(draft.renewalMonths, 1, RENEWAL_MONTHS_MAXIMUM)) {
      problems.renewalMonths = MESSAGES.contractInvalidMonths;
    }
  }

  return problems;
}

function Choice<Value extends string>({
  legend,
  onChange,
  options,
  value,
}: {
  legend: string;
  onChange: (value: Value) => void;
  options: { label: string; value: Value }[];
  value: Value;
}): ReactNode {
  const group = useId();

  return (
    <fieldset className="choice">
      <legend className="field__label">{legend}</legend>
      {options.map((option) => (
        <label className="choice__option" key={option.value}>
          <input
            checked={value === option.value}
            name={group}
            onChange={() => onChange(option.value)}
            type="radio"
            value={option.value}
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}

function Select({
  children,
  error,
  label,
  onChange,
  value,
}: {
  children: ReactNode;
  error?: string;
  label: string;
  onChange: (value: string) => void;
  value: string;
}): ReactNode {
  const id = useId();

  const errorId = useId();

  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <select
        aria-describedby={error ? errorId : undefined}
        aria-invalid={error ? true : undefined}
        className="select"
        id={id}
        onChange={(event) => onChange(event.target.value)}
        value={value}
      >
        {children}
      </select>
      {error ? (
        <p className="field__error" id={errorId}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

function RoomChoice({
  accountId,
  change,
  draft,
  problems,
}: StepProps & { accountId: string }): ReactNode {
  const { retry, state } = useLoad(`${accountId}:${draft.propertyId}`, () =>
    getProperty(accountId, draft.propertyId),
  );

  if (state.status === 'loading') {
    return <p role="status">{MESSAGES.loading}</p>;
  }

  if (state.status === 'failed') {
    return <ContractLoadFailure failure={state.failure} onRetry={retry} />;
  }

  const rooms = state.data.rooms.filter((room) => room.archivedAt === null);

  if (rooms.length === 0) {
    return <p className="field__help">{MESSAGES.contractNoRooms}</p>;
  }

  return (
    <>
      <Choice
        legend={MESSAGES.contractScopeLabel}
        onChange={(scope) =>
          change({
            roomId: scope === ROOM_SCOPE ? (rooms[0]?.id ?? '') : '',
            scope,
          })
        }
        options={[
          { label: MESSAGES.contractScopeWhole, value: WHOLE_SCOPE },
          { label: MESSAGES.contractScopeRoom, value: ROOM_SCOPE },
        ]}
        value={draft.scope}
      />
      {draft.scope === ROOM_SCOPE ? (
        <Select
          error={problems.roomId}
          label={MESSAGES.contractRoomLabel}
          onChange={(roomId) => change({ roomId })}
          value={draft.roomId}
        >
          {rooms.some((room) => room.id === draft.roomId) ? null : (
            <option value="">{MESSAGES.contractChooseRoom}</option>
          )}
          {rooms.map((room) => (
            <option key={room.id} value={room.id}>
              {room.name}
            </option>
          ))}
        </Select>
      ) : null}
    </>
  );
}

function SpaceStep({
  accountId,
  change,
  draft,
  problems,
  properties,
}: StepProps & { accountId: string; properties: Property[] }): ReactNode {
  const isListed = properties.some(
    (property) => property.id === draft.propertyId,
  );

  return (
    <>
      <Select
        error={problems.propertyId}
        label={MESSAGES.contractPropertyLabel}
        onChange={(propertyId) =>
          change({ propertyId, roomId: '', scope: WHOLE_SCOPE })
        }
        value={isListed ? draft.propertyId : ''}
      >
        {isListed ? null : (
          <option value="">{MESSAGES.contractChooseProperty}</option>
        )}
        {properties.map((property) => (
          <option key={property.id} value={property.id}>
            {property.name}
          </option>
        ))}
      </Select>
      {isListed ? (
        <RoomChoice
          accountId={accountId}
          change={change}
          draft={draft}
          key={draft.propertyId}
          problems={problems}
        />
      ) : null}
    </>
  );
}

// Warns while the dates are typed; the API still decides when the contract is signed.
function ConflictHint({
  accountId,
  contractId,
  draft,
}: {
  accountId: string;
  contractId: string | null;
  draft: Draft;
}): ReactNode {
  const day = useDay();

  const { state } = useLoad(`${accountId}:${draft.propertyId}`, () =>
    listContracts(accountId, draft.propertyId),
  );

  if (state.status !== 'ready' || !draft.startDate || !draft.endDate) {
    return null;
  }

  const roomId = draft.scope === ROOM_SCOPE ? draft.roomId : null;

  const taken = state.data
    .filter(
      (contract) =>
        contract.id !== contractId &&
        contract.status !== ContractStatusEnum.DRAFT &&
        contract.status !== ContractStatusEnum.CANCELLED &&
        (roomId === null ||
          contract.room === null ||
          contract.room.id === roomId),
    )
    .map(reservedPeriod)
    .filter(
      (period) =>
        period.startDate <= draft.endDate && period.endDate >= draft.startDate,
    );

  if (taken.length === 0) return null;

  return (
    <div className="notice" role="status">
      <p>{MESSAGES.contractDatesTaken}</p>
      <ul>
        {taken.map((period) => (
          <li key={`${period.startDate}:${period.endDate}`}>
            {day(period.startDate)} {MESSAGES.contractDateTo}{' '}
            {day(period.endDate)}
          </li>
        ))}
      </ul>
      <p>{MESSAGES.contractDatesTakenHelp}</p>
    </div>
  );
}

function SignersStep({
  adding,
  change,
  draft,
  newTenant,
  onAdding,
  onNewTenant,
  problems,
  tenantProblems,
  tenants,
}: StepProps & {
  adding: boolean;
  newTenant: typeof EMPTY_TENANT;
  // Null when the person may not create tenants.
  onAdding: ((adding: boolean) => void) | null;
  onNewTenant: (tenant: typeof EMPTY_TENANT) => void;
  tenantProblems: TenantProblems;
  tenants: Tenant[];
}): ReactNode {
  const errorId = useId();

  const toggle = (tenantId: string): void => {
    change({
      tenantIds: draft.tenantIds.includes(tenantId)
        ? draft.tenantIds.filter((id) => id !== tenantId)
        : [...draft.tenantIds, tenantId],
    });
  };

  return (
    <>
      {tenants.length === 0 ? (
        <p className="notice">{MESSAGES.contractNoTenants}</p>
      ) : (
        <fieldset
          aria-describedby={problems.tenantIds ? errorId : undefined}
          className="choice"
        >
          <legend className="field__label">
            {MESSAGES.contractSignersLabel}
          </legend>
          {tenants.map((tenant) => (
            <label className="choice__option" key={tenant.id}>
              <input
                checked={draft.tenantIds.includes(tenant.id)}
                onChange={() => toggle(tenant.id)}
                type="checkbox"
              />
              {tenant.name}
            </label>
          ))}
        </fieldset>
      )}
      {problems.tenantIds ? (
        <p className="field__error" id={errorId}>
          {problems.tenantIds}
        </p>
      ) : null}
      {onAdding && !adding ? (
        <div className="form__actions">
          <button
            className="button"
            onClick={() => onAdding(true)}
            type="button"
          >
            {MESSAGES.contractNewTenant}
          </button>
        </div>
      ) : null}
      {onAdding && adding ? (
        <fieldset className="subform">
          <legend className="field__label">{MESSAGES.contractNewTenant}</legend>
          <TenantInputs
            draft={newTenant}
            onChange={onNewTenant}
            problems={tenantProblems}
          />
          <div className="form__actions">
            <button className="button" type="submit">
              {MESSAGES.portfolioAddTenant}
            </button>
            <button
              className="button"
              onClick={() => onAdding(false)}
              type="button"
            >
              {MESSAGES.contractNewTenantCancel}
            </button>
          </div>
        </fieldset>
      ) : null}
    </>
  );
}

function RentStep({ change, draft, problems }: StepProps): ReactNode {
  return (
    <>
      <p className="field__help">{MESSAGES.contractOptionalHelp}</p>
      <TextField
        error={problems.rentAmount}
        help={MESSAGES.contractAmountHelp}
        inputMode="decimal"
        label={MESSAGES.contractRentLabel}
        maxLength={MONEY_MAXIMUM_LENGTH}
        onChange={(rentAmount) => change({ rentAmount })}
        value={draft.rentAmount}
      />
      <Select
        error={problems.rentFrequency}
        label={MESSAGES.contractFrequencyLabel}
        onChange={(value) =>
          change({
            rentFrequency:
              RENT_FREQUENCIES.find((frequency) => frequency === value) ??
              DEFAULT_FREQUENCY,
          })
        }
        value={draft.rentFrequency}
      >
        {RENT_FREQUENCIES.map((frequency) => (
          <option key={frequency} value={frequency}>
            {FREQUENCY_LABELS[frequency]}
          </option>
        ))}
      </Select>
      <TextField
        error={problems.depositAmount}
        help={MESSAGES.contractAmountHelp}
        inputMode="decimal"
        label={MESSAGES.contractDepositLabel}
        maxLength={MONEY_MAXIMUM_LENGTH}
        onChange={(depositAmount) => change({ depositAmount })}
        value={draft.depositAmount}
      />
    </>
  );
}

function HouseholdStep({ change, draft, problems }: StepProps): ReactNode {
  return (
    <>
      <p className="field__help">{MESSAGES.contractOptionalHelp}</p>
      <TextField
        error={problems.otherAdults}
        help={MESSAGES.contractOtherAdultsHelp}
        inputMode="numeric"
        label={MESSAGES.contractOtherAdultsLabel}
        maxLength={String(OCCUPANTS_MAXIMUM).length}
        onChange={(otherAdults) => change({ otherAdults })}
        value={draft.otherAdults}
      />
      <TextField
        error={problems.children}
        inputMode="numeric"
        label={MESSAGES.contractChildrenLabel}
        maxLength={String(OCCUPANTS_MAXIMUM).length}
        onChange={(children) => change({ children })}
        value={draft.children}
      />
      <Choice
        legend={MESSAGES.contractPetsLabel}
        onChange={(pets) => change({ pets })}
        options={PET_ANSWERS.map((answer) => ({
          label: PET_LABELS[answer],
          value: answer,
        }))}
        value={draft.pets}
      />
    </>
  );
}

function RenewalStep({ change, draft, problems }: StepProps): ReactNode {
  return (
    <>
      <Choice
        legend={MESSAGES.contractRenewsLabel}
        onChange={(renews) => change({ renews })}
        options={[
          { label: MESSAGES.contractRenewsYes, value: PetAnswerEnum.YES },
          { label: MESSAGES.contractRenewsNo, value: PetAnswerEnum.NO },
        ]}
        value={draft.renews}
      />
      {draft.renews === PetAnswerEnum.YES ? (
        <>
          <TextField
            error={problems.renewalMonths}
            help={MESSAGES.contractRenewalMonthsHelp}
            inputMode="numeric"
            label={MESSAGES.contractRenewalMonthsLabel}
            maxLength={String(RENEWAL_MONTHS_MAXIMUM).length}
            onChange={(renewalMonths) => change({ renewalMonths })}
            value={draft.renewalMonths}
          />
          <DateField
            error={problems.noticeDeadline}
            help={MESSAGES.contractNoticeDeadlineHelp}
            label={MESSAGES.contractNoticeDeadlineLabel}
            onChange={(noticeDeadline) => change({ noticeDeadline })}
            value={draft.noticeDeadline}
          />
        </>
      ) : null}
    </>
  );
}

function Wizard({
  cancelHref,
  contractId,
  initial,
  lists,
  save,
  steps,
}: {
  cancelHref: string;
  contractId: string | null;
  initial: Draft;
  lists: Lists;
  save: (draft: Draft) => Promise<ApiResult<Contract>>;
  steps: Step[];
}): ReactNode {
  const { account } = useSession();

  const router = useRouter();

  const day = useDay();

  const [draft, setDraft] = useState(initial);

  const [index, setIndex] = useState(0);

  const [problems, setProblems] = useState<Problems>({});

  const [error, setError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);

  const [tenants, setTenants] = useState(lists.tenants);

  const [adding, setAdding] = useState(false);

  const [newTenant, setNewTenant] = useState(EMPTY_TENANT);

  const [tenantProblems, setTenantProblems] = useState<TenantProblems>({});

  const heading = useRef<HTMLHeadingElement>(null);

  const isFirstRender = useRef(true);

  const step = steps[index] ?? RENEWAL_STEP;

  const isLast = index === steps.length - 1;

  // Moves the keyboard and the screen reader to the new question.
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;

      return;
    }

    heading.current?.focus();
  }, [index]);

  const change: Change = (changes) => {
    setDraft((previous) => ({ ...previous, ...changes }));
  };

  const go = (target: number): void => {
    setError(null);

    setProblems({});

    setAdding(false);

    setIndex(target);
  };

  const addTenant = (): void => {
    const found = checkTenant(newTenant);

    setTenantProblems(found);

    if (Object.keys(found).length > 0) {
      setError(MESSAGES.portfolioFieldsInvalid);

      return;
    }

    setBusy(true);

    setError(null);

    void addPropertyTenant(account.id, draft.propertyId, {
      ...toTenantFields(newTenant),
    }).then((result) => {
      setBusy(false);

      if (!result.ok) {
        setError(portfolioFailure(result));

        setTenantProblems(serverTenantProblems(result.fields));

        return;
      }

      setTenants((previous) => [...previous, result.data].sort(byName));

      change({ tenantIds: [...draft.tenantIds, result.data.id] });

      setNewTenant(EMPTY_TENANT);

      setAdding(false);

      setProblems({});
    });
  };

  const send = (): void => {
    setBusy(true);

    setError(null);

    void save(draft).then((result) => {
      if (result.ok) {
        router.push(viewContractPath(result.data.id));

        return;
      }

      setBusy(false);

      setError(contractFailure(result, day));

      setProblems(
        Object.fromEntries(
          result.fields.map((field) => [field, MESSAGES.portfolioInvalidValue]),
        ),
      );

      const target = steps.findIndex((candidate) =>
        result.fields.some((field) => FIELD_STEPS[field] === candidate),
      );

      if (target !== NOT_FOUND) setIndex(target);
    });
  };

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();

    if (step === SIGNERS_STEP && adding) {
      addTenant();

      return;
    }

    const found = check(step, draft);

    setProblems(found);

    if (Object.keys(found).length > 0) {
      setError(MESSAGES.portfolioFieldsInvalid);

      return;
    }

    if (isLast) {
      send();

      return;
    }

    go(index + 1);
  };

  const shared = { change, draft, problems };

  return (
    <section className="panel">
      <p className="steps">
        {MESSAGES.contractStep} {index + 1} {MESSAGES.contractStepOf}{' '}
        {steps.length}
      </p>
      <h2 className="panel__title" ref={heading} tabIndex={-1}>
        {STEP_TITLES[step]}
      </h2>
      <form className="form" noValidate onSubmit={submit}>
        <FormError message={error} />
        {step === SPACE_STEP ? (
          <SpaceStep
            {...shared}
            accountId={account.id}
            properties={lists.properties}
          />
        ) : null}
        {step === DATES_STEP ? (
          <>
            <DateField
              error={problems.startDate}
              label={MESSAGES.contractStartLabel}
              onChange={(startDate) => change({ startDate })}
              value={draft.startDate}
            />
            <DateField
              error={problems.endDate}
              help={MESSAGES.contractEndHelp}
              label={MESSAGES.contractEndLabel}
              onChange={(endDate) => change({ endDate })}
              value={draft.endDate}
            />
            <ConflictHint
              accountId={account.id}
              contractId={contractId}
              draft={draft}
            />
          </>
        ) : null}
        {step === SIGNERS_STEP ? (
          <SignersStep
            {...shared}
            adding={adding}
            newTenant={newTenant}
            onAdding={
              account.access.tenants === AccessLevelEnum.EDITOR
                ? (value) => {
                    setError(null);

                    setTenantProblems({});

                    setAdding(value);
                  }
                : null
            }
            onNewTenant={setNewTenant}
            tenantProblems={tenantProblems}
            tenants={tenants}
          />
        ) : null}
        {step === RENT_STEP ? <RentStep {...shared} /> : null}
        {step === HOUSEHOLD_STEP ? <HouseholdStep {...shared} /> : null}
        {step === RENEWAL_STEP ? <RenewalStep {...shared} /> : null}
        <div className="form__actions">
          <button
            className="button button--primary"
            disabled={busy || (step === SIGNERS_STEP && adding)}
            type={step === SIGNERS_STEP && adding ? 'button' : 'submit'}
          >
            {isLast
              ? contractId === null
                ? MESSAGES.contractSaveDraft
                : MESSAGES.save
              : MESSAGES.contractContinue}
          </button>
          {index > 0 ? (
            <button
              className="button"
              disabled={busy}
              onClick={() => go(index - 1)}
              type="button"
            >
              {MESSAGES.contractBack}
            </button>
          ) : null}
          <Link className="button" href={cancelHref}>
            {MESSAGES.cancel}
          </Link>
        </div>
      </form>
    </section>
  );
}

async function loadLists(accountId: string): Promise<ApiResult<Lists>> {
  const properties = await listProperties(accountId, false);

  if (!properties.ok) return properties;

  const tenants = await listTenants(accountId);

  if (!tenants.ok) return tenants;

  return {
    data: {
      properties: properties.data,
      tenants: tenants.data
        .filter((tenant) => tenant.archivedAt === null)
        .sort(byName),
    },
    ok: true,
  };
}

function NewLoaded(): ReactNode {
  const { account } = useSession();

  const { retry, state } = useLoad(account.id, () => loadLists(account.id));

  if (state.status === 'loading') {
    return <p role="status">{MESSAGES.loading}</p>;
  }

  if (state.status === 'failed') {
    return <ContractLoadFailure failure={state.failure} onRetry={retry} />;
  }

  if (state.data.properties.length === 0) {
    return (
      <>
        <p className="notice">{MESSAGES.contractNoProperties}</p>
        {account.access.properties === AccessLevelEnum.EDITOR ? (
          <div className="form__actions">
            <Link
              className="button button--primary"
              href={PagePathEnum.NEW_PROPERTY}
            >
              {MESSAGES.portfolioAddProperty}
            </Link>
          </div>
        ) : null}
      </>
    );
  }

  return (
    <Wizard
      cancelHref={PagePathEnum.CONTRACTS}
      contractId={null}
      initial={EMPTY}
      lists={state.data}
      save={(draft) => createContract(account.id, toFields(draft))}
      steps={DRAFT_STEPS}
    />
  );
}

function canUseLists(access: {
  contracts: string;
  properties: string;
  tenants: string;
}): boolean {
  return (
    access.contracts === AccessLevelEnum.EDITOR &&
    access.properties !== AccessLevelEnum.NO_ACCESS &&
    access.tenants !== AccessLevelEnum.NO_ACCESS
  );
}

export function NewContract(): ReactNode {
  const { account } = useSession();

  return (
    <>
      <PageHeader
        description={MESSAGES.contractNewDescription}
        title={MESSAGES.contractNewTitle}
      />
      {canUseLists(account.access) ? (
        <NewLoaded key={account.id} />
      ) : (
        <p className="notice">{MESSAGES.contractNeedsAccess}</p>
      )}
      <BackToContracts />
    </>
  );
}

interface Editing extends Lists {
  contract: Contract;
}

async function loadEditing(
  accountId: string,
  contractId: string,
  withLists: boolean,
): Promise<ApiResult<Editing>> {
  const contract = await getContract(accountId, contractId);

  if (!contract.ok) return contract;

  if (contract.data.status !== ContractStatusEnum.DRAFT || !withLists) {
    return {
      data: { contract: contract.data, properties: [], tenants: [] },
      ok: true,
    };
  }

  const lists = await loadLists(accountId);

  if (!lists.ok) return lists;

  return { data: { ...lists.data, contract: contract.data }, ok: true };
}

function EditLoaded({ contractId }: { contractId: string }): ReactNode {
  const { account } = useSession();

  const withLists = canUseLists(account.access);

  const { retry, state } = useLoad(`${account.id}:${contractId}`, () =>
    loadEditing(account.id, contractId, withLists),
  );

  if (state.status === 'loading') {
    return <p role="status">{MESSAGES.loading}</p>;
  }

  if (state.status === 'failed') {
    return <ContractLoadFailure failure={state.failure} onRetry={retry} />;
  }

  const { contract } = state.data;

  if (account.access.contracts !== AccessLevelEnum.EDITOR) {
    return <p className="notice">{MESSAGES.portfolioErrorForbidden}</p>;
  }

  if (contract.status === ContractStatusEnum.DRAFT) {
    return withLists ? (
      <Wizard
        cancelHref={viewContractPath(contractId)}
        contractId={contractId}
        initial={toDraft(contract)}
        lists={state.data}
        save={(draft) =>
          updateContract(account.id, contractId, toFields(draft))
        }
        steps={DRAFT_STEPS}
      />
    ) : (
      <p className="notice">{MESSAGES.contractNeedsAccess}</p>
    );
  }

  if (contract.status !== ContractStatusEnum.SIGNED) {
    return <p className="notice">{MESSAGES.contractErrorState}</p>;
  }

  return (
    <>
      <p className="notice">{MESSAGES.contractSignedEditNotice}</p>
      <Wizard
        cancelHref={viewContractPath(contractId)}
        contractId={contractId}
        initial={toDraft(contract)}
        lists={state.data}
        save={(draft) =>
          updateContract(account.id, contractId, toOpenFields(draft))
        }
        steps={SIGNED_STEPS}
      />
    </>
  );
}

export function EditContract(): ReactNode {
  const contractId = useRecordId();

  return (
    <>
      <PageHeader
        description={MESSAGES.contractEditDescription}
        title={MESSAGES.contractEditTitle}
      />
      {contractId ? (
        <EditLoaded contractId={contractId} key={contractId} />
      ) : (
        <p className="notice">{MESSAGES.portfolioMissingRecord}</p>
      )}
      <BackToContracts />
    </>
  );
}
