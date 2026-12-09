import { EXPENSE_CURRENCY } from '@rent-hub/contracts';
import type {
  Maintenance,
  MaintenanceFields,
  MaintenanceState,
} from '@rent-hub/contracts';

import { allows } from '../../domain/access.ts';
import type { Area, Operation } from '../../domain/access.ts';
import {
  COMPLETED_STATUS,
  canChangeStatus,
  timingProblems,
} from '../../domain/maintenance.ts';
import type { MaintenanceProblem } from '../../domain/maintenance.ts';
import type { AccountService } from '../accounts/account-service.ts';
import {
  CREATED_ACTION,
  EXPENSE_LINKED_ACTION,
  EXPENSE_UNLINKED_ACTION,
  MAINTENANCE_RESOURCE,
  PROPERTY_RESOURCE,
  UPDATED_ACTION,
} from '../activity.ts';
import type { ActivityRecord } from '../activity.ts';
import type { AuthenticatedUser } from '../auth/auth-service.ts';
import type { Clock, Secrets } from '../auth/ports.ts';
import type { DocumentAttachments } from '../documents/ports.ts';
import { toExpense } from '../expenses/expense-service.ts';
import type { ExpenseRepository } from '../expenses/ports.ts';
import { newDeletion } from '../lifecycle/lifecycle-service.ts';
import type {
  PortfolioGuards,
  PortfolioRepository,
} from '../portfolio/ports.ts';
import type {
  LinkedExpense,
  MaintenanceFilter,
  MaintenanceRecord,
  MaintenanceRepository,
  PropertyMaintenance,
} from './ports.ts';

const MAINTENANCE_AREA: Area = 'maintenance';

const EXPENSES_AREA: Area = 'expenses';

const MAINTENANCE_RECORD_TYPE = MAINTENANCE_RESOURCE;

export type MaintenanceErrorReason =
  | 'archived'
  | 'changed'
  | 'documents'
  | 'expense_linked'
  | 'expense_property'
  | 'forbidden'
  | 'invalid'
  | 'not_found'
  | 'status';

export class MaintenanceError extends Error {
  // The dates that do not fit; empty unless the reason is invalid.
  readonly problems: MaintenanceProblem[];

  readonly reason: MaintenanceErrorReason;

  constructor(
    reason: MaintenanceErrorReason,
    problems: MaintenanceProblem[] = [],
  ) {
    super(reason);
    this.problems = problems;
    this.reason = reason;
  }
}

export type NewMaintenance = MaintenanceFields & Partial<MaintenanceState>;

export type MaintenanceChanges = Partial<MaintenanceFields & MaintenanceState>;

export interface MaintenanceDependencies {
  accounts: AccountService;
  clock: Clock;
  documents: DocumentAttachments;
  expenses: Pick<ExpenseRepository, 'find'>;
  properties: Pick<PortfolioRepository, 'findProperty'>;
  repository: MaintenanceRepository;
  secrets: Secrets;
}

export interface MaintenanceService {
  create(
    user: AuthenticatedUser,
    accountId: string,
    propertyId: string,
    fields: NewMaintenance,
  ): Promise<Maintenance>;

  get(
    user: AuthenticatedUser,
    accountId: string,
    maintenanceId: string,
  ): Promise<Maintenance>;

  // Makes an expense of the same property an actual cost of the record. Linking it again changes nothing.
  linkExpense(
    user: AuthenticatedUser,
    accountId: string,
    maintenanceId: string,
    expenseId: string,
  ): Promise<Maintenance>;

  list(
    user: AuthenticatedUser,
    accountId: string,
    filter: MaintenanceFilter,
  ): Promise<Maintenance[]>;

  // Fails when the property does not exist, where list would find nothing.
  listForProperty(
    user: AuthenticatedUser,
    accountId: string,
    propertyId: string,
    filter: Omit<MaintenanceFilter, 'propertyId'>,
  ): Promise<Maintenance[]>;

  remove(
    user: AuthenticatedUser,
    accountId: string,
    maintenanceId: string,
  ): Promise<void>;

  // The expense itself stays as it is.
  unlinkExpense(
    user: AuthenticatedUser,
    accountId: string,
    maintenanceId: string,
    expenseId: string,
  ): Promise<Maintenance>;

  update(
    user: AuthenticatedUser,
    accountId: string,
    maintenanceId: string,
    changes: MaintenanceChanges,
  ): Promise<Maintenance>;
}

// The expenses are null for a member who cannot read them.
function toMaintenance(
  record: MaintenanceRecord,
  linked: LinkedExpense[] | null,
): Maintenance {
  const expenses =
    linked
      ?.filter((link) => link.maintenanceId === record.id)
      .map((link) => toExpense(link.expense)) ?? null;

  return {
    actualAmount:
      expenses?.reduce((sum, expense) => sum + expense.amount, 0) ?? null,
    completedDate: record.completedDate,
    createdAt: record.createdAt,
    currency: EXPENSE_CURRENCY,
    description: record.description,
    estimatedAmount: record.estimatedAmount,
    expenses,
    id: record.id,
    plannedDate: record.plannedDate,
    propertyId: record.propertyId,
    reportedDate: record.reportedDate,
    status: record.status,
    title: record.title,
    updatedAt: record.updatedAt,
  };
}

// A completion date that is sent is used as sent. Otherwise leaving the completed status takes the date with it.
function nextCompletedDate(
  record: MaintenanceRecord,
  changes: MaintenanceChanges,
): string | null {
  if (changes.completedDate !== undefined) return changes.completedDate;

  const status = changes.status ?? record.status;

  return status === COMPLETED_STATUS ? record.completedDate : null;
}

function requireValidTiming(record: MaintenanceRecord): void {
  const problems = timingProblems(record);

  if (problems.length > 0) throw new MaintenanceError('invalid', problems);
}

/**
 * Adds maintenance records to what stops a property from being deleted: they
 * would be left without a property, so the property is archived instead.
 */
export function withMaintenanceBlocks(
  guards: PortfolioGuards,
  maintenance: PropertyMaintenance,
): PortfolioGuards {
  return {
    linkBlocks: guards.linkBlocks,

    async propertyBlocks(accountId, propertyId) {
      const blocks = await guards.propertyBlocks(accountId, propertyId);

      return {
        ...blocks,
        history:
          blocks.history ||
          (await maintenance.hasActive(accountId, propertyId)),
      };
    },

    roomBlocks: guards.roomBlocks,

    tenantBlocks: guards.tenantBlocks,
  };
}

export function createMaintenanceService(
  dependencies: MaintenanceDependencies,
): MaintenanceService {
  const { accounts, clock, documents, expenses, properties } = dependencies;

  const { repository, secrets } = dependencies;

  // Returns whether the member can also read expenses.
  async function authorize(
    user: AuthenticatedUser,
    accountId: string,
    operation: Operation,
    needsExpenses = false,
  ): Promise<boolean> {
    const { access } = await accounts.getAccess(user, accountId);

    const readsExpenses = allows(access[EXPENSES_AREA], 'read');

    if (
      !allows(access[MAINTENANCE_AREA], operation) ||
      (needsExpenses && !readsExpenses)
    ) {
      throw new MaintenanceError('forbidden');
    }

    return readsExpenses;
  }

  async function existing(
    accountId: string,
    maintenanceId: string,
  ): Promise<MaintenanceRecord> {
    const record = await repository.find(accountId, maintenanceId);

    if (!record) throw new MaintenanceError('not_found');

    return record;
  }

  function activity(
    record: MaintenanceRecord,
    action: string,
    user: AuthenticatedUser,
    occurredAt: string,
  ): ActivityRecord {
    return {
      accountId: record.accountId,
      action,
      actorUserId: user.userId,
      area: MAINTENANCE_AREA,
      associatedArea: null,
      id: secrets.createId(),
      occurredAt,
      resourceId: record.id,
      resourceType: MAINTENANCE_RESOURCE,
    };
  }

  async function withExpenses(
    record: MaintenanceRecord,
    readsExpenses: boolean,
  ): Promise<Maintenance> {
    return toMaintenance(
      record,
      readsExpenses
        ? await repository.listExpenses(record.accountId, record.id)
        : null,
    );
  }

  async function listed(
    accountId: string,
    filter: MaintenanceFilter,
    readsExpenses: boolean,
  ): Promise<Maintenance[]> {
    const [records, linked] = await Promise.all([
      repository.list(accountId, filter),
      readsExpenses ? repository.listExpenses(accountId, null) : null,
    ]);

    return records.map((record) => toMaintenance(record, linked));
  }

  async function requireOpenProperty(
    accountId: string,
    propertyId: string,
  ): Promise<void> {
    const property = await properties.findProperty(accountId, propertyId);

    if (!property) throw new MaintenanceError('not_found');

    if (property.archivedAt !== null) throw new MaintenanceError('archived');
  }

  return {
    async create(user, accountId, propertyId, fields) {
      const readsExpenses = await authorize(user, accountId, 'write');

      await requireOpenProperty(accountId, propertyId);

      const now = clock.now().toISOString();

      const record: MaintenanceRecord = {
        completedDate: null,
        status: 'open',
        ...fields,
        accountId,
        createdAt: now,
        id: secrets.createId(),
        propertyId,
        updatedAt: now,
      };

      requireValidTiming(record);

      const inserted = await repository.insert(
        record,
        activity(record, CREATED_ACTION, user, now),
      );

      if (inserted) return toMaintenance(record, readsExpenses ? [] : null);

      // The property was archived or deleted meanwhile.
      await requireOpenProperty(accountId, propertyId);

      throw new MaintenanceError('not_found');
    },

    async get(user, accountId, maintenanceId) {
      const readsExpenses = await authorize(user, accountId, 'read');

      return withExpenses(
        await existing(accountId, maintenanceId),
        readsExpenses,
      );
    },

    async linkExpense(user, accountId, maintenanceId, expenseId) {
      await authorize(user, accountId, 'write', true);

      const record = await existing(accountId, maintenanceId);

      const expense = await expenses.find(accountId, expenseId);

      if (!expense) throw new MaintenanceError('not_found');

      if (expense.propertyId !== record.propertyId) {
        throw new MaintenanceError('expense_property');
      }

      const linkedTo = await repository.findLink(accountId, expenseId);

      if (linkedTo === maintenanceId) return withExpenses(record, true);

      if (linkedTo !== null) throw new MaintenanceError('expense_linked');

      const now = clock.now().toISOString();

      const linked = await repository.linkExpense(
        {
          accountId,
          expenseId,
          linkedAt: now,
          maintenanceId,
          propertyId: record.propertyId,
        },
        activity(record, EXPENSE_LINKED_ACTION, user, now),
      );

      if (linked) return withExpenses(record, true);

      // Something changed meanwhile: say what, as far as it can still be told.
      const taken = await repository.findLink(accountId, expenseId);

      if (taken === maintenanceId) return withExpenses(record, true);

      throw new MaintenanceError(
        taken === null ? 'not_found' : 'expense_linked',
      );
    },

    async list(user, accountId, filter) {
      const readsExpenses = await authorize(user, accountId, 'read');

      return listed(accountId, filter, readsExpenses);
    },

    async listForProperty(user, accountId, propertyId, filter) {
      const readsExpenses = await authorize(user, accountId, 'read');

      const property = await properties.findProperty(accountId, propertyId);

      if (!property) throw new MaintenanceError('not_found');

      return listed(accountId, { ...filter, propertyId }, readsExpenses);
    },

    async remove(user, accountId, maintenanceId) {
      await authorize(user, accountId, 'write');

      const record = await existing(accountId, maintenanceId);

      const hasDocuments = (): Promise<boolean> =>
        documents.hasActive(accountId, MAINTENANCE_RECORD_TYPE, maintenanceId);

      if (await hasDocuments()) throw new MaintenanceError('documents');

      const deleted = await repository.softDelete(
        newDeletion(
          {
            accountId,
            area: MAINTENANCE_AREA,
            associatedArea: null,
            label: record.title,
            parent: {
              resourceId: record.propertyId,
              resourceType: PROPERTY_RESOURCE,
            },
            resourceId: record.id,
            resourceType: MAINTENANCE_RESOURCE,
          },
          user.userId,
          secrets.createId(),
          clock.now(),
        ),
      );

      if (deleted) return;

      throw new MaintenanceError(
        (await hasDocuments()) ? 'documents' : 'not_found',
      );
    },

    async unlinkExpense(user, accountId, maintenanceId, expenseId) {
      await authorize(user, accountId, 'write', true);

      const record = await existing(accountId, maintenanceId);

      const unlinked = await repository.unlinkExpense(
        accountId,
        maintenanceId,
        expenseId,
        activity(
          record,
          EXPENSE_UNLINKED_ACTION,
          user,
          clock.now().toISOString(),
        ),
      );

      if (!unlinked) throw new MaintenanceError('not_found');

      return withExpenses(record, true);
    },

    async update(user, accountId, maintenanceId, changes) {
      const readsExpenses = await authorize(user, accountId, 'write');

      const record = await existing(accountId, maintenanceId);

      const status = changes.status ?? record.status;

      if (!canChangeStatus(record.status, status)) {
        throw new MaintenanceError('status');
      }

      const now = clock.now().toISOString();

      const next: MaintenanceRecord = {
        ...record,
        ...changes,
        completedDate: nextCompletedDate(record, changes),
        status,
        updatedAt: now,
      };

      requireValidTiming(next);

      const updated = await repository.update(
        next,
        record.status,
        activity(next, UPDATED_ACTION, user, now),
      );

      if (updated) return withExpenses(next, readsExpenses);

      // Either it was deleted, or its status changed under this request.
      await existing(accountId, maintenanceId);

      throw new MaintenanceError('changed');
    },
  };
}
