import {
  ActivityActionEnum,
  ActivityResourceEnum,
  EXPENSE_CURRENCY,
} from '@rent-hub/contracts';
import type {
  Expense,
  ExpenseFields,
  ExpenseTotals,
} from '@rent-hub/contracts';

import { allows } from '../../domain/access.ts';
import type { Area, Operation } from '../../domain/access.ts';
import { expenseTotals } from '../../domain/expenses.ts';
import type { AccountService } from '../accounts/account-service.ts';
import type { ActivityRecord } from '../activity.ts';
import type { AuthenticatedUser } from '../auth/auth-service.ts';
import type { Clock, Secrets } from '../auth/ports.ts';
import type { DocumentAttachments } from '../documents/ports.ts';
import { newDeletion } from '../lifecycle/lifecycle-service.ts';
import type {
  PortfolioGuards,
  PortfolioRepository,
} from '../portfolio/ports.ts';
import type {
  ExpenseFilter,
  ExpenseRecord,
  ExpenseRepository,
  ExpenseRequestKey,
  KeyedExpense,
  PropertyExpenses,
} from './ports.ts';

const EXPENSES_AREA: Area = 'expenses';

const EXPENSE_RECORD_TYPE = ActivityResourceEnum.EXPENSE;

const REQUEST_KEY_RETENTION_HOURS = 24;

const MILLISECONDS_PER_HOUR = 3_600_000;

export type ExpenseErrorReason =
  'archived' | 'documents' | 'forbidden' | 'key_reused' | 'not_found';

export class ExpenseError extends Error {
  readonly reason: ExpenseErrorReason;

  constructor(reason: ExpenseErrorReason) {
    super(reason);
    this.reason = reason;
  }
}

export type ExpenseChanges = Partial<ExpenseFields>;

export type ExpensePeriod = Omit<ExpenseFilter, 'propertyId'>;

export interface ExpenseList {
  expenses: Expense[];
  totals: ExpenseTotals;
}

export interface ExpenseDependencies {
  accounts: AccountService;
  clock: Clock;
  documents: DocumentAttachments;
  properties: Pick<PortfolioRepository, 'findProperty'>;
  repository: ExpenseRepository;
  secrets: Secrets;
}

export interface ExpenseService {
  // A request key makes a repeated request record the expense only once.
  create(
    user: AuthenticatedUser,
    accountId: string,
    propertyId: string,
    fields: ExpenseFields,
    requestKey: string | null,
  ): Promise<Expense>;

  get(
    user: AuthenticatedUser,
    accountId: string,
    expenseId: string,
  ): Promise<Expense>;

  list(
    user: AuthenticatedUser,
    accountId: string,
    filter: ExpenseFilter,
  ): Promise<ExpenseList>;

  // Fails when the property does not exist, where list would find nothing.
  listForProperty(
    user: AuthenticatedUser,
    accountId: string,
    propertyId: string,
    period: ExpensePeriod,
  ): Promise<ExpenseList>;

  remove(
    user: AuthenticatedUser,
    accountId: string,
    expenseId: string,
  ): Promise<void>;

  update(
    user: AuthenticatedUser,
    accountId: string,
    expenseId: string,
    changes: ExpenseChanges,
  ): Promise<Expense>;
}

export function toExpense(record: ExpenseRecord): Expense {
  return {
    amount: record.amount,
    category: record.category,
    createdAt: record.createdAt,
    currency: EXPENSE_CURRENCY,
    description: record.description,
    expenseDate: record.expenseDate,
    id: record.id,
    propertyId: record.propertyId,
    updatedAt: record.updatedAt,
  };
}

function toList(records: ExpenseRecord[]): ExpenseList {
  return {
    expenses: records.map(toExpense),
    totals: expenseTotals(records),
  };
}

/**
 * Adds expenses to what stops a property from being deleted: they are
 * financial history, so the property is archived instead.
 */
export function withExpenseBlocks(
  guards: PortfolioGuards,
  expenses: PropertyExpenses,
): PortfolioGuards {
  return {
    linkBlocks: guards.linkBlocks,

    async propertyBlocks(accountId, propertyId) {
      const blocks = await guards.propertyBlocks(accountId, propertyId);

      return {
        ...blocks,
        history:
          blocks.history || (await expenses.hasActive(accountId, propertyId)),
      };
    },

    roomBlocks: guards.roomBlocks,

    tenantBlocks: guards.tenantBlocks,
  };
}

export function createExpenseService(
  dependencies: ExpenseDependencies,
): ExpenseService {
  const { accounts, clock, documents, properties, repository, secrets } =
    dependencies;

  async function authorize(
    user: AuthenticatedUser,
    accountId: string,
    operation: Operation,
  ): Promise<void> {
    const { access } = await accounts.getAccess(user, accountId);

    if (!allows(access[EXPENSES_AREA], operation)) {
      throw new ExpenseError('forbidden');
    }
  }

  async function existing(
    accountId: string,
    expenseId: string,
  ): Promise<ExpenseRecord> {
    const record = await repository.find(accountId, expenseId);

    if (!record) throw new ExpenseError('not_found');

    return record;
  }

  function activity(
    record: ExpenseRecord,
    action: string,
    user: AuthenticatedUser,
    occurredAt: string,
  ): ActivityRecord {
    return {
      accountId: record.accountId,
      action,
      actorUserId: user.userId,
      area: EXPENSES_AREA,
      associatedArea: null,
      id: secrets.createId(),
      occurredAt,
      resourceId: record.id,
      resourceType: ActivityResourceEnum.EXPENSE,
    };
  }

  async function requestOf(
    key: string | null,
    propertyId: string,
    fields: ExpenseFields,
  ): Promise<ExpenseRequestKey | null> {
    if (key === null) return null;

    const expiredBefore = new Date(
      clock.now().getTime() -
        REQUEST_KEY_RETENTION_HOURS * MILLISECONDS_PER_HOUR,
    ).toISOString();

    const fingerprint = await secrets.hashToken(
      JSON.stringify([
        propertyId,
        fields.amount,
        fields.category,
        fields.description,
        fields.expenseDate,
      ]),
    );

    return { expiredBefore, fingerprint, key };
  }

  /** The expense a key already recorded; the same key with another request is refused. */
  function replayed(known: KeyedExpense, request: ExpenseRequestKey): Expense {
    if (known.fingerprint !== request.fingerprint) {
      throw new ExpenseError('key_reused');
    }

    return toExpense(known.record);
  }

  async function requireOpenProperty(
    accountId: string,
    propertyId: string,
  ): Promise<void> {
    const property = await properties.findProperty(accountId, propertyId);

    if (!property) throw new ExpenseError('not_found');

    if (property.archivedAt !== null) throw new ExpenseError('archived');
  }

  return {
    async create(user, accountId, propertyId, fields, requestKey) {
      await authorize(user, accountId, 'write');

      const request = await requestOf(requestKey, propertyId, fields);

      const known = request
        ? await repository.findByRequestKey(accountId, request)
        : null;

      if (request && known) return replayed(known, request);

      await requireOpenProperty(accountId, propertyId);

      const now = clock.now().toISOString();

      const record: ExpenseRecord = {
        ...fields,
        accountId,
        createdAt: now,
        id: secrets.createId(),
        propertyId,
        updatedAt: now,
      };

      const inserted = await repository.insert(
        record,
        request,
        activity(record, ActivityActionEnum.CREATED, user, now),
      );

      if (inserted) return toExpense(record);

      // Either the same request arrived twice at once, or the property changed meanwhile.
      const taken = request
        ? await repository.findByRequestKey(accountId, request)
        : null;

      if (request && taken) return replayed(taken, request);

      await requireOpenProperty(accountId, propertyId);

      throw new ExpenseError('not_found');
    },

    async get(user, accountId, expenseId) {
      await authorize(user, accountId, 'read');

      return toExpense(await existing(accountId, expenseId));
    },

    async list(user, accountId, filter) {
      await authorize(user, accountId, 'read');

      return toList(await repository.list(accountId, filter));
    },

    async listForProperty(user, accountId, propertyId, period) {
      await authorize(user, accountId, 'read');

      const property = await properties.findProperty(accountId, propertyId);

      if (!property) throw new ExpenseError('not_found');

      return toList(
        await repository.list(accountId, { ...period, propertyId }),
      );
    },

    async remove(user, accountId, expenseId) {
      await authorize(user, accountId, 'write');

      const record = await existing(accountId, expenseId);

      const hasDocuments = (): Promise<boolean> =>
        documents.hasActive(accountId, EXPENSE_RECORD_TYPE, expenseId);

      if (await hasDocuments()) throw new ExpenseError('documents');

      const deleted = await repository.softDelete(
        newDeletion(
          {
            accountId,
            area: EXPENSES_AREA,
            associatedArea: null,
            label: record.description ?? record.expenseDate,
            parent: {
              resourceId: record.propertyId,
              resourceType: ActivityResourceEnum.PROPERTY,
            },
            resourceId: record.id,
            resourceType: ActivityResourceEnum.EXPENSE,
          },
          user.userId,
          secrets.createId(),
          clock.now(),
        ),
      );

      if (deleted) return;

      throw new ExpenseError(
        (await hasDocuments()) ? 'documents' : 'not_found',
      );
    },

    async update(user, accountId, expenseId, changes) {
      await authorize(user, accountId, 'write');

      const record = await existing(accountId, expenseId);

      const now = clock.now().toISOString();

      const next: ExpenseRecord = { ...record, ...changes, updatedAt: now };

      const updated = await repository.update(
        next,
        activity(next, ActivityActionEnum.UPDATED, user, now),
      );

      if (!updated) throw new ExpenseError('not_found');

      return toExpense(next);
    },
  };
}
