import {
  ActivityActionEnum,
  ActivityResourceEnum,
  AreaEnum,
  CURRENCY,
  ContractStatusEnum,
  LABEL_SEPARATOR,
} from '@rent-hub/contracts';
import type {
  Contract,
  ContractConflict,
  ContractFields,
  ContractPeriod,
  ContractStatus,
  NonRenewal,
  RenewalConfirmationRequest,
} from '@rent-hub/contracts';

import {
  NO_BLOCKS,
  allows,
  businessDate,
  contractStatus,
  effectiveEnd,
  hasStarted,
  isRenewalPending,
  noticeReminders,
  proposedPeriod,
  renewalState,
  reservedEnd,
} from '../../domain/index.ts';
import type { Area, AreaAccess, Operation } from '../../domain/index.ts';
import type { AccountService } from '../accounts/index.ts';
import type { ActivityRecord } from '../index.ts';
import type { DocumentAttachments } from '../documents/index.ts';
import type { AuthenticatedUser, Clock, Secrets } from '../auth/index.ts';
import { newDeletion } from '../lifecycle/index.ts';
import type {
  PortfolioGuards,
  PortfolioRepository,
} from '../portfolio/index.ts';

import type {
  ContractChange,
  ContractRecord,
  ContractRepository,
  SignerRecord,
} from './ports.ts';

const READ: Operation = 'read';

const WRITE: Operation = 'write';

const FIRST_VERSION = 1;

const LAST = -1;

// Signers are listed by name without regard to letter case, as the database lists them.
const SORT_LOCALE = 'en';

const SORT_SENSITIVITY = 'base';

// Fields of a signed contract that stay open to change; the rest need a return to draft.
const OPEN_WHEN_SIGNED: readonly (keyof ContractFields)[] = [
  'children',
  'noticeDeadline',
  'noticeReminderDays',
  'otherAdults',
  'pets',
  'renewalMonths',
];

export type ContractErrorReason =
  | 'archived'
  | 'changed'
  | 'conflict'
  | 'documents'
  | 'events'
  | 'forbidden'
  | 'invalid_field'
  | 'no_renewal'
  | 'not_deletable'
  | 'not_found'
  | 'payments'
  | 'signed'
  | 'started'
  | 'state';

export class ContractError extends Error {
  readonly conflicts: ContractConflict[];

  readonly field: string | null;

  readonly reason: ContractErrorReason;

  constructor(
    reason: ContractErrorReason,
    detail: { conflicts?: ContractConflict[]; field?: string } = {},
  ) {
    super(reason);

    this.conflicts = detail.conflicts ?? [];

    this.field = detail.field ?? null;

    this.reason = reason;
  }
}

export interface ContractFilter {
  propertyId: string | null;
  status: ContractStatus | null;
}

// Runs after a renewal is confirmed, so that rent for the new period can follow.
export type RenewalConfirmed = (
  user: AuthenticatedUser,
  accountId: string,
  contractId: string,
) => Promise<void>;

export interface ContractDependencies {
  accounts: AccountService;
  afterRenewal?: RenewalConfirmed;
  clock: Clock;
  documents: DocumentAttachments;
  portfolio: PortfolioRepository;
  repository: ContractRepository;
  secrets: Secrets;
}

export interface ContractService {
  cancel(
    user: AuthenticatedUser,
    accountId: string,
    contractId: string,
  ): Promise<Contract>;

  confirmRenewal(
    user: AuthenticatedUser,
    accountId: string,
    contractId: string,
    next: RenewalConfirmationRequest,
  ): Promise<Contract>;

  create(
    user: AuthenticatedUser,
    accountId: string,
    fields: ContractFields,
  ): Promise<Contract>;

  get(
    user: AuthenticatedUser,
    accountId: string,
    contractId: string,
  ): Promise<Contract>;

  list(
    user: AuthenticatedUser,
    accountId: string,
    filter: ContractFilter,
  ): Promise<Contract[]>;

  recordNonRenewal(
    user: AuthenticatedUser,
    accountId: string,
    contractId: string,
    nonRenewal: NonRenewal,
  ): Promise<Contract>;

  remove(
    user: AuthenticatedUser,
    accountId: string,
    contractId: string,
  ): Promise<void>;

  removeEarlyEnd(
    user: AuthenticatedUser,
    accountId: string,
    contractId: string,
  ): Promise<Contract>;

  removeNonRenewal(
    user: AuthenticatedUser,
    accountId: string,
    contractId: string,
  ): Promise<Contract>;

  returnToDraft(
    user: AuthenticatedUser,
    accountId: string,
    contractId: string,
  ): Promise<Contract>;

  setEarlyEnd(
    user: AuthenticatedUser,
    accountId: string,
    contractId: string,
    date: string,
  ): Promise<Contract>;

  sign(
    user: AuthenticatedUser,
    accountId: string,
    contractId: string,
  ): Promise<Contract>;

  undoRenewal(
    user: AuthenticatedUser,
    accountId: string,
    contractId: string,
  ): Promise<Contract>;

  update(
    user: AuthenticatedUser,
    accountId: string,
    contractId: string,
    changes: Partial<ContractFields>,
  ): Promise<Contract>;
}

interface Step {
  action: string;
  addPeriod?: ContractPeriod;
  checkConflict?: boolean;
  removePeriod?: number;
  replaceSigners?: boolean;
  requireActiveParties?: boolean;
  requireNoPayments?: boolean;
}

type ContractParties = Pick<
  Contract,
  | 'id'
  | 'property'
  | 'rentAmount'
  | 'rentFrequency'
  | 'room'
  | 'signers'
  | 'startDate'
  | 'status'
>;

// The space, the signers and the rent of a contract; names follow the caller's access to properties and tenants.
export function contractParties(
  record: ContractRecord,
  access: AreaAccess,
  today: string,
): ContractParties {
  const showsProperty = allows(access[AreaEnum.PROPERTIES], READ);

  const showsTenants = allows(access[AreaEnum.TENANTS], READ);

  return {
    id: record.id,
    property: {
      id: record.propertyId,
      name: showsProperty ? record.propertyName : null,
    },
    rentAmount: record.rentAmount,
    rentFrequency: record.rentFrequency,
    room:
      record.roomId === null
        ? null
        : { id: record.roomId, name: showsProperty ? record.roomName : null },
    signers: record.signers.map((signer) => ({
      id: signer.tenantId,
      name: showsTenants ? signer.name : null,
    })),
    startDate: record.startDate,
    status: contractStatus(record, today),
  };
}

function toContract(
  record: ContractRecord,
  today: string,
  access: AreaAccess,
): Contract {
  const state = renewalState(record);

  return {
    ...contractParties(record, access, today),
    cancelledAt: record.cancelledAt,
    children: record.children,
    createdAt: record.createdAt,
    currency: CURRENCY,
    currentEndDate: record.currentEndDate,
    depositAmount: record.depositAmount,
    earlyEndDate: record.earlyEndDate,
    effectiveEndDate: effectiveEnd(record),
    endDate: record.endDate,
    noticeDeadline: record.noticeDeadline,
    noticeReminderDays: record.noticeReminderDays,
    noticeReminders: noticeReminders(
      record.noticeDeadline,
      record.noticeReminderDays,
      today,
    ),
    otherAdults: record.otherAdults,
    periods: record.periods,
    pets: record.pets,
    renewal: {
      nonRenewal:
        record.nonRenewalNoticeDate !== null &&
        record.nonRenewalEndDate !== null
          ? {
              intendedEndDate: record.nonRenewalEndDate,
              noticeSentDate: record.nonRenewalNoticeDate,
            }
          : null,
      proposed:
        state === 'upcoming' && record.renewalMonths !== null
          ? proposedPeriod(record.currentEndDate, record.renewalMonths)
          : null,
      state,
    },
    renewalMonths: record.renewalMonths,
    signedAt: record.signedAt,
    updatedAt: record.updatedAt,
  };
}

function label(record: ContractRecord): string {
  const space = [record.propertyName, record.roomName]
    .filter((name) => name !== null)
    .join(LABEL_SEPARATOR);

  return `${space} (${record.startDate} – ${record.endDate})`;
}

export function createContractService(
  dependencies: ContractDependencies,
): ContractService {
  const { accounts, clock, documents, portfolio, repository, secrets } =
    dependencies;

  function today(): string {
    return businessDate(clock.now());
  }

  async function authorize(
    user: AuthenticatedUser,
    accountId: string,
    operation: Operation,
    alsoRead: Area[] = [],
  ): Promise<AreaAccess> {
    const { access } = await accounts.getAccess(user, accountId);

    const isAllowed =
      allows(access[AreaEnum.CONTRACTS], operation) &&
      alsoRead.every((area) => allows(access[area], READ));

    if (!isAllowed) throw new ContractError('forbidden');

    return access;
  }

  async function contract(
    accountId: string,
    contractId: string,
  ): Promise<ContractRecord> {
    const record = await repository.find(accountId, contractId);

    if (!record) throw new ContractError('not_found');

    return record;
  }

  function requireSigned(record: ContractRecord): void {
    if (record.status !== ContractStatusEnum.SIGNED)
      throw new ContractError('state');
  }

  // Fills the names and refuses a property, room, or signer that is missing or archived.
  async function withParties(
    record: ContractRecord,
    tenantIds: string[],
  ): Promise<ContractRecord> {
    const property = await portfolio.findProperty(
      record.accountId,
      record.propertyId,
    );

    if (!property) {
      throw new ContractError('invalid_field', { field: 'propertyId' });
    }

    const room =
      record.roomId === null
        ? null
        : await portfolio.findRoom(
            record.accountId,
            record.propertyId,
            record.roomId,
          );

    if (record.roomId !== null && !room) {
      throw new ContractError('invalid_field', { field: 'roomId' });
    }

    const signers: SignerRecord[] = [];

    for (const tenantId of new Set(tenantIds)) {
      const tenant = await portfolio.findTenant(record.accountId, tenantId);

      if (!tenant) {
        throw new ContractError('invalid_field', { field: 'tenantIds' });
      }

      if (tenant.archivedAt !== null) throw new ContractError('archived');

      signers.push({ name: tenant.name, tenantId });
    }

    if (property.archivedAt !== null || (room && room.archivedAt !== null)) {
      throw new ContractError('archived');
    }

    return {
      ...record,
      propertyName: property.name,
      roomName: room?.name ?? null,
      signers: signers.sort(
        (first, second) =>
          first.name.localeCompare(second.name, SORT_LOCALE, {
            sensitivity: SORT_SENSITIVITY,
          }) || first.tenantId.localeCompare(second.tenantId),
      ),
    };
  }

  function requireConsistent(record: ContractRecord): void {
    if (record.endDate < record.startDate) {
      throw new ContractError('invalid_field', { field: 'endDate' });
    }

    if ((record.rentAmount === null) !== (record.rentFrequency === null)) {
      throw new ContractError('invalid_field', { field: 'rentFrequency' });
    }

    if (record.signers.length === 0) {
      throw new ContractError('invalid_field', { field: 'tenantIds' });
    }
  }

  function activity(
    user: AuthenticatedUser,
    record: ContractRecord,
    action: string,
    now: string,
  ): ActivityRecord {
    return {
      accountId: record.accountId,
      action,
      actorUserId: user.userId,
      area: AreaEnum.CONTRACTS,
      associatedArea: null,
      id: secrets.createId(),
      occurredAt: now,
      resourceId: record.id,
      resourceType: ActivityResourceEnum.CONTRACT,
    };
  }

  // Says why a change was not applied: the contract is gone, blocked, or was changed meanwhile.
  async function explain(change: ContractChange): Promise<never> {
    const { record } = change;

    if (!(await repository.find(record.accountId, record.id))) {
      throw new ContractError('not_found');
    }

    if (change.checkConflict) {
      const conflicts = await repository.conflicts(record);

      if (conflicts.length > 0) {
        throw new ContractError('conflict', { conflicts });
      }
    }

    if (
      change.requireActiveParties &&
      !(await repository.hasActiveParties(record))
    ) {
      throw new ContractError('archived');
    }

    if (
      change.requireNoPayments &&
      (await repository.hasPayments(record.accountId, record.id))
    ) {
      throw new ContractError('payments');
    }

    throw new ContractError('changed');
  }

  async function apply(
    user: AuthenticatedUser,
    record: ContractRecord,
    next: Partial<ContractRecord>,
    step: Step,
  ): Promise<ContractRecord> {
    const now = clock.now().toISOString();

    const merged: ContractRecord = {
      ...record,
      ...next,
      updatedAt: now,
      version: record.version + 1,
    };

    const updated: ContractRecord = {
      ...merged,
      reservedEndDate: reservedEnd(merged),
    };

    const change: ContractChange = {
      activity: activity(user, updated, step.action, now),
      addPeriod: step.addPeriod ?? null,
      checkConflict:
        (step.checkConflict ?? false) &&
        updated.status === ContractStatusEnum.SIGNED,
      expectedVersion: record.version,
      record: updated,
      removePeriod: step.removePeriod ?? null,
      replaceSigners: step.replaceSigners ?? false,
      requireActiveParties: step.requireActiveParties ?? false,
      requireNoPayments: step.requireNoPayments ?? false,
    };

    if (change.checkConflict) {
      const conflicts = await repository.conflicts(updated);

      if (conflicts.length > 0) {
        throw new ContractError('conflict', { conflicts });
      }
    }

    if (!(await repository.save(change))) await explain(change);

    return updated;
  }

  async function change(
    user: AuthenticatedUser,
    accountId: string,
    contractId: string,
    decide: (
      record: ContractRecord,
    ) => { next: Partial<ContractRecord>; step: Step } | null,
  ): Promise<Contract> {
    const access = await authorize(user, accountId, WRITE);

    const record = await contract(accountId, contractId);

    const decision = decide(record);

    const result = decision
      ? await apply(user, record, decision.next, decision.step)
      : record;

    return toContract(result, today(), access);
  }

  return {
    cancel(user, accountId, contractId) {
      return change(user, accountId, contractId, (record) => {
        if (record.status === ContractStatusEnum.CANCELLED) return null;

        if (
          record.status === ContractStatusEnum.SIGNED &&
          hasStarted(record, today())
        ) {
          throw new ContractError('started');
        }

        return {
          next: {
            cancelledAt: clock.now().toISOString(),
            status: ContractStatusEnum.CANCELLED,
          },
          // Rent already recorded would be left without a signed contract.
          step: {
            action: ActivityActionEnum.CANCELLED,
            requireNoPayments: true,
          },
        };
      });
    },

    async confirmRenewal(user, accountId, contractId, terms) {
      const confirmed = await change(user, accountId, contractId, (record) => {
        if (!isRenewalPending(record) || record.renewalMonths === null) {
          throw new ContractError('no_renewal');
        }

        const period: ContractPeriod = {
          ...proposedPeriod(record.currentEndDate, record.renewalMonths),
          confirmedAt: clock.now().toISOString(),
          sequence: record.periods.length + 1,
        };

        return {
          next: {
            currentEndDate: period.endDate,
            // The deadline belonged to the renewal just resolved.
            noticeDeadline: terms.noticeDeadline ?? null,
            periods: [...record.periods, period],
            renewalMonths:
              terms.renewalMonths === undefined
                ? record.renewalMonths
                : terms.renewalMonths,
          },
          step: {
            action: ActivityActionEnum.RENEWAL_CONFIRMED,
            addPeriod: period,
            checkConflict: true,
          },
        };
      });

      await dependencies.afterRenewal?.(user, accountId, contractId);

      return confirmed;
    },

    async create(user, accountId, fields) {
      const access = await authorize(user, accountId, WRITE, [
        AreaEnum.PROPERTIES,
        AreaEnum.TENANTS,
      ]);

      const now = clock.now().toISOString();

      const { tenantIds, ...terms } = fields;

      const draft: ContractRecord = {
        ...terms,
        accountId,
        cancelledAt: null,
        createdAt: now,
        currentEndDate: fields.endDate,
        earlyEndDate: null,
        id: secrets.createId(),
        nonRenewalEndDate: null,
        nonRenewalNoticeDate: null,
        periods: [],
        propertyName: '',
        reservedEndDate: fields.endDate,
        roomName: null,
        signedAt: null,
        signers: [],
        status: ContractStatusEnum.DRAFT,
        updatedAt: now,
        version: FIRST_VERSION,
      };

      const withNames = await withParties(draft, tenantIds);

      const record: ContractRecord = {
        ...withNames,
        reservedEndDate: reservedEnd(withNames),
      };

      requireConsistent(record);

      const inserted = await repository.insert(
        record,
        activity(user, record, ActivityActionEnum.CREATED, now),
      );

      if (!inserted) throw new ContractError('archived');

      return toContract(record, today(), access);
    },

    async get(user, accountId, contractId) {
      const access = await authorize(user, accountId, READ);

      return toContract(await contract(accountId, contractId), today(), access);
    },

    async list(user, accountId, filter) {
      const access = await authorize(user, accountId, READ);

      const records = await repository.list(accountId, filter.propertyId);

      const day = today();

      return records
        .map((record) => toContract(record, day, access))
        .filter(
          (entry) => filter.status === null || entry.status === filter.status,
        );
    },

    recordNonRenewal(user, accountId, contractId, nonRenewal) {
      return change(user, accountId, contractId, (record) => {
        const isOpen =
          isRenewalPending(record) ||
          (record.status === ContractStatusEnum.SIGNED &&
            record.earlyEndDate === null &&
            record.nonRenewalNoticeDate !== null);

        if (!isOpen) throw new ContractError('no_renewal');

        if (
          nonRenewal.intendedEndDate < record.startDate ||
          nonRenewal.intendedEndDate > record.currentEndDate
        ) {
          throw new ContractError('invalid_field', {
            field: 'intendedEndDate',
          });
        }

        return {
          next: {
            nonRenewalEndDate: nonRenewal.intendedEndDate,
            nonRenewalNoticeDate: nonRenewal.noticeSentDate,
          },
          step: { action: ActivityActionEnum.NON_RENEWAL_RECORDED },
        };
      });
    },

    async remove(user, accountId, contractId) {
      await authorize(user, accountId, WRITE);

      const record = await contract(accountId, contractId);

      if (record.status === ContractStatusEnum.SIGNED) {
        throw new ContractError('not_deletable');
      }

      if (
        await documents.hasActive(
          accountId,
          ActivityResourceEnum.CONTRACT,
          record.id,
        )
      ) {
        throw new ContractError('documents');
      }

      const deleted = await repository.softDelete(
        newDeletion(
          {
            accountId,
            area: AreaEnum.CONTRACTS,
            associatedArea: null,
            label: label(record),
            parent: {
              resourceId: record.propertyId,
              resourceType: ActivityResourceEnum.PROPERTY,
            },
            resourceId: record.id,
            resourceType: ActivityResourceEnum.CONTRACT,
          },
          user.userId,
          secrets.createId(),
          clock.now(),
        ),
        record.version,
      );

      if (!deleted) throw new ContractError('changed');
    },

    removeEarlyEnd(user, accountId, contractId) {
      return change(user, accountId, contractId, (record) => {
        requireSigned(record);

        if (record.earlyEndDate === null) return null;

        return {
          next: { earlyEndDate: null },
          step: {
            action: ActivityActionEnum.EARLY_END_REMOVED,
            checkConflict: true,
          },
        };
      });
    },

    removeNonRenewal(user, accountId, contractId) {
      return change(user, accountId, contractId, (record) => {
        requireSigned(record);

        if (record.nonRenewalNoticeDate === null) return null;

        return {
          next: { nonRenewalEndDate: null, nonRenewalNoticeDate: null },
          step: {
            action: ActivityActionEnum.NON_RENEWAL_REMOVED,
            checkConflict: true,
          },
        };
      });
    },

    returnToDraft(user, accountId, contractId) {
      return change(user, accountId, contractId, (record) => {
        if (record.status === ContractStatusEnum.DRAFT) return null;

        requireSigned(record);

        const hasEvents =
          record.periods.length > 0 ||
          record.earlyEndDate !== null ||
          record.nonRenewalNoticeDate !== null;

        if (hasEvents) throw new ContractError('events');

        return {
          next: { signedAt: null, status: ContractStatusEnum.DRAFT },
          step: {
            action: ActivityActionEnum.RETURNED_TO_DRAFT,
            requireNoPayments: true,
          },
        };
      });
    },

    setEarlyEnd(user, accountId, contractId, date) {
      return change(user, accountId, contractId, (record) => {
        requireSigned(record);

        if (date < record.startDate || date >= record.currentEndDate) {
          throw new ContractError('invalid_field', { field: 'date' });
        }

        if (record.earlyEndDate === date) return null;

        return {
          next: { earlyEndDate: date },
          step: { action: ActivityActionEnum.ENDED_EARLY, checkConflict: true },
        };
      });
    },

    sign(user, accountId, contractId) {
      return change(user, accountId, contractId, (record) => {
        if (record.status === ContractStatusEnum.SIGNED) return null;

        if (record.status !== ContractStatusEnum.DRAFT)
          throw new ContractError('state');

        return {
          next: {
            signedAt: clock.now().toISOString(),
            status: ContractStatusEnum.SIGNED,
          },
          step: {
            action: ActivityActionEnum.SIGNED,
            checkConflict: true,
            requireActiveParties: true,
          },
        };
      });
    },

    undoRenewal(user, accountId, contractId) {
      return change(user, accountId, contractId, (record) => {
        requireSigned(record);

        const last = record.periods.at(LAST);

        if (!last) throw new ContractError('no_renewal');

        if (
          record.earlyEndDate !== null ||
          record.nonRenewalNoticeDate !== null
        ) {
          throw new ContractError('events');
        }

        const periods = record.periods.slice(0, LAST);

        return {
          next: {
            currentEndDate: periods.at(LAST)?.endDate ?? record.endDate,
            periods,
          },
          step: {
            action: ActivityActionEnum.RENEWAL_UNDONE,
            checkConflict: true,
            removePeriod: last.sequence,
          },
        };
      });
    },

    async update(user, accountId, contractId, changes) {
      const { tenantIds, ...terms } = changes;

      const access = await authorize(user, accountId, WRITE, [
        ...(terms.propertyId !== undefined || terms.roomId !== undefined
          ? [AreaEnum.PROPERTIES]
          : []),
        ...(tenantIds === undefined ? [] : [AreaEnum.TENANTS]),
      ]);

      const record = await contract(accountId, contractId);

      if (record.status === ContractStatusEnum.CANCELLED)
        throw new ContractError('state');

      if (record.status === ContractStatusEnum.SIGNED) {
        const isLocked = Object.keys(changes).some(
          (field) => !OPEN_WHEN_SIGNED.some((open) => open === field),
        );

        if (isLocked) throw new ContractError('signed');

        return toContract(
          await apply(user, record, terms, {
            action: ActivityActionEnum.UPDATED,
            checkConflict: true,
          }),
          today(),
          access,
        );
      }

      const merged: ContractRecord = { ...record, ...terms };

      const next = await withParties(
        {
          ...merged,
          currentEndDate: merged.endDate,
          // A room belongs to one property, so a new property drops the old room unless one is given.
          roomId:
            terms.propertyId !== undefined &&
            terms.propertyId !== record.propertyId &&
            terms.roomId === undefined
              ? null
              : merged.roomId,
        },
        tenantIds ?? record.signers.map((signer) => signer.tenantId),
      );

      requireConsistent(next);

      return toContract(
        await apply(user, record, next, {
          action: ActivityActionEnum.UPDATED,
          replaceSigners: true,
          requireActiveParties: true,
        }),
        today(),
        access,
      );
    },
  };
}

/**
 * What contracts stop in the portfolio: a signed contract that has not ended,
 * or an unresolved renewal, stops archiving and deleting; any contract that is
 * still kept stops deleting.
 */
export function createContractGuards(
  repository: ContractRepository,
  clock: Clock,
): PortfolioGuards {
  return {
    async linkBlocks(accountId, propertyId, tenantId) {
      return {
        ...NO_BLOCKS,
        history: await repository.signs(accountId, propertyId, tenantId),
      };
    },

    propertyBlocks: (accountId, propertyId) =>
      repository.propertyBlocks(
        accountId,
        propertyId,
        businessDate(clock.now()),
      ),

    roomBlocks: (accountId, roomId) =>
      repository.roomBlocks(accountId, roomId, businessDate(clock.now())),

    tenantBlocks: (accountId, tenantId) =>
      repository.tenantBlocks(accountId, tenantId),
  };
}
