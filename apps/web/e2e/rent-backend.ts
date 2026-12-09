import type { Page, Route } from '@playwright/test';
import { MONTHS_PER_YEAR } from '@rent-hub/contracts';

import {
  data,
  error,
  idSequence,
  listPage,
  noContent,
  notFound,
  queuedFailure,
  readRequest,
} from './mock-route';
import type { Failure, Fields, MockRequest } from './mock-route';
import { ROOM_ID, SIGNED_CONTRACT_ID } from './contracts-backend';
import { PROPERTY_ID, TENANT_ID } from './portfolio-backend';
import type { Portfolio } from './portfolio-backend';
import { NOW } from './fixtures';

const TODAY = NOW.slice(0, 10);
const RENT_ROUTE =
  /\/api\/v1\/accounts\/[^/]+\/(rent$|rent\?|contracts\/[^/]+\/(rent|expected-rents|rent-receipts|deposit-movements|rent-changes)|expected-rents\/|rent-reductions\/|rent-receipts\/|deposit-movements\/|rent-changes\/)/;
const CONTRACT_START = '2026-01-01';
const CONTRACT_END = '2026-12-31';
export const PAID_RENT_ID = 'rent-10';
export const LATE_RENT_ID = 'rent-11';
export const OPEN_RENT_ID = 'rent-12';
export const FIRST_RECEIPT_ID = 'receipt-1';
export const DEPOSIT_ID = 'deposit-1';

interface StoredRent {
  amount: number;
  dueDate: string;
  id: string;
  note: string | null;
  periodEnd: string;
  periodStart: string;
}

interface StoredReceipt {
  allocations: { amount: number; expectedRentId: string }[];
  amount: number;
  id: string;
  method: string | null;
  note: string | null;
  receivedDate: string;
}

interface StoredReduction {
  amount: number;
  expectedRentId: string;
  explanation: string;
  id: string;
}

interface StoredMovement {
  amount: number;
  date: string;
  explanation: string | null;
  id: string;
  kind: string;
}

interface StoredChange {
  effectiveDate: string;
  id: string;
  newAmount: number;
  note: string | null;
  noticeSentDate: string | null;
  previousAmount: number | null;
  status: string;
}

export interface Rent {
  changes: StoredChange[];
  deletedPeriods: {
    endDate: string;
    expectedRentId: string;
    startDate: string;
  }[];
  // Answers the next change with this error instead of applying it.
  failNext: Failure | null;
  history: Fields[];
  movements: StoredMovement[];
  // Makes the first generated period a partial one.
  partialFirst: boolean;
  receipts: StoredReceipt[];
  reductions: StoredReduction[];
  rents: StoredRent[];
  requests: {
    body: Fields;
    key: string | null;
    method: string;
    path: string;
  }[];
  schedule: Fields | null;
  suppressedPeriods: { endDate: string; startDate: string }[];
}

function monthEnd(year: number, month: number): string {
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

function monthStart(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}-01`;
}

function monthly(id: string, month: number, amount: number): StoredRent {
  return {
    amount,
    dueDate: `2026-${String(month).padStart(2, '0')}-08`,
    id,
    note: null,
    periodEnd: monthEnd(2026, month),
    periodStart: monthStart(2026, month),
  };
}

// October is paid, November is late with 200,00 € missing, and December is due today.
export function createRent(): Rent {
  return {
    changes: [],
    deletedPeriods: [],
    failNext: null,
    history: [
      {
        action: 'added',
        actorUserId: 'user-1',
        amountAfter: 45_000,
        amountBefore: null,
        dateAfter: '2026-10-05',
        dateBefore: null,
        id: 'history-1',
        occurredAt: '2026-10-05T10:00:00.000Z',
        relatedId: null,
        subjectId: FIRST_RECEIPT_ID,
        subjectType: 'rent_receipt',
      },
    ],
    movements: [
      {
        amount: 90_000,
        date: '2026-01-01',
        explanation: null,
        id: DEPOSIT_ID,
        kind: 'received',
      },
    ],
    partialFirst: false,
    receipts: [
      {
        allocations: [{ amount: 45_000, expectedRentId: PAID_RENT_ID }],
        amount: 45_000,
        id: FIRST_RECEIPT_ID,
        method: 'bank_transfer',
        note: null,
        receivedDate: '2026-10-05',
      },
      {
        allocations: [{ amount: 25_000, expectedRentId: LATE_RENT_ID }],
        amount: 25_000,
        id: 'receipt-2',
        method: null,
        note: null,
        receivedDate: '2026-11-10',
      },
    ],
    reductions: [],
    rents: [
      monthly(PAID_RENT_ID, 10, 45_000),
      monthly(LATE_RENT_ID, 11, 45_000),
      monthly(OPEN_RENT_ID, 12, 45_000),
    ],
    requests: [],
    schedule: null,
    suppressedPeriods: [],
  };
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function allocatedTo(rent: Rent, rentId: string): number {
  return sum(
    rent.receipts.flatMap((receipt) =>
      receipt.allocations
        .filter((allocation) => allocation.expectedRentId === rentId)
        .map((allocation) => allocation.amount),
    ),
  );
}

function reducedOf(rent: Rent, rentId: string): number {
  return sum(
    rent.reductions
      .filter((reduction) => reduction.expectedRentId === rentId)
      .map((reduction) => reduction.amount),
  );
}

function remainingOf(rent: Rent, entry: StoredRent): number {
  return entry.amount - allocatedTo(rent, entry.id) - reducedOf(rent, entry.id);
}

function statusOf(rent: Rent, entry: StoredRent): string {
  const remaining = remainingOf(rent, entry);

  if (remaining === 0) return 'settled';
  if (TODAY > entry.dueDate) return 'overdue';

  return remaining === entry.amount ? 'open' : 'partial';
}

function depositBalance(movements: StoredMovement[]): number {
  return sum(
    movements.map((movement) =>
      movement.kind === 'received' ? movement.amount : -movement.amount,
    ),
  );
}

function contractOf(portfolio: Portfolio) {
  const property = portfolio.properties.find(
    (candidate) => candidate.id === PROPERTY_ID,
  );

  return {
    endDate: CONTRACT_END,
    id: SIGNED_CONTRACT_ID,
    property: { id: PROPERTY_ID, name: property?.fields.name ?? null },
    rentAmount: 45_000,
    rentFrequency: 'monthly',
    room: {
      id: ROOM_ID,
      name:
        property?.rooms.find((candidate) => candidate.id === ROOM_ID)?.name ??
        null,
    },
    signers: [
      {
        id: TENANT_ID,
        name:
          portfolio.tenants.find((tenant) => tenant.id === TENANT_ID)?.fields
            .name ?? null,
      },
    ],
    startDate: CONTRACT_START,
    status: 'signed',
  };
}

function summaryOf(rent: Rent) {
  const allocatedAmount = sum(
    rent.rents.map((entry) => allocatedTo(rent, entry.id)),
  );
  const receivedAmount = sum(rent.receipts.map((receipt) => receipt.amount));

  return {
    allocatedAmount,
    creditAmount: receivedAmount - allocatedAmount,
    expectedAmount: sum(rent.rents.map((entry) => entry.amount)),
    outstandingAmount: sum(rent.rents.map((entry) => remainingOf(rent, entry))),
    overdueAmount: sum(
      rent.rents
        .filter((entry) => statusOf(rent, entry) === 'overdue')
        .map((entry) => remainingOf(rent, entry)),
    ),
    receivedAmount,
    reducedAmount: sum(rent.rents.map((entry) => reducedOf(rent, entry.id))),
  };
}

function ledgerOf(rent: Rent, portfolio: Portfolio) {
  const stamps = { createdAt: NOW, updatedAt: NOW };
  const kindTotal = (kind: string) =>
    sum(
      rent.movements
        .filter((movement) => movement.kind === kind)
        .map((movement) => movement.amount),
    );

  return {
    contract: contractOf(portfolio),
    currency: 'EUR',
    deletedPeriods: rent.deletedPeriods,
    deposit: {
      agreedAmount: 90_000,
      balance: depositBalance(rent.movements),
      deductedAmount: kindTotal('deducted'),
      movements: rent.movements.map((movement) => ({ ...movement, ...stamps })),
      receivedAmount: kindTotal('received'),
      returnedAmount: kindTotal('returned'),
    },
    expectedRents: rent.rents.map((entry) => ({
      ...entry,
      ...stamps,
      allocatedAmount: allocatedTo(rent, entry.id),
      allocations: rent.receipts.flatMap((receipt) =>
        receipt.allocations
          .filter((allocation) => allocation.expectedRentId === entry.id)
          .map((allocation) => ({ ...allocation, receiptId: receipt.id })),
      ),
      reducedAmount: reducedOf(rent, entry.id),
      reductions: rent.reductions
        .filter((reduction) => reduction.expectedRentId === entry.id)
        .map(({ amount, explanation, id }) => ({
          amount,
          explanation,
          id,
          ...stamps,
        })),
      remainingAmount: remainingOf(rent, entry),
      status: statusOf(rent, entry),
    })),
    receipts: rent.receipts.map((receipt) => {
      const allocatedAmount = sum(
        receipt.allocations.map((allocation) => allocation.amount),
      );

      return {
        ...receipt,
        ...stamps,
        allocatedAmount,
        allocations: receipt.allocations.map((allocation) => ({
          ...allocation,
          receiptId: receipt.id,
        })),
        unallocatedAmount: receipt.amount - allocatedAmount,
      };
    }),
    rentChanges: rent.changes.map((change) => ({
      ...change,
      ...stamps,
      appliedAt: change.status === 'applied' ? NOW : null,
      cancelledAt: change.status === 'cancelled' ? NOW : null,
    })),
    schedule: rent.schedule,
    summary: summaryOf(rent),
    suppressedPeriods: rent.suppressedPeriods,
  };
}

function suggest(rent: Rent, amount: number) {
  let left = amount;

  return [...rent.rents]
    .sort((first, second) => first.dueDate.localeCompare(second.dueDate))
    .flatMap((entry) => {
      const share = Math.min(left, remainingOf(rent, entry));

      left -= share;

      return share > 0 ? [{ amount: share, expectedRentId: entry.id }] : [];
    });
}

// One entry for each month of the contract that has no rent yet; the others are reported as skipped.
function generationOf(rent: Rent, body: Fields) {
  const entries: Fields[] = [];
  const skipped: Fields[] = [];
  const dueDay = String(body.dueDay ?? 1).padStart(2, '0');

  for (let month = 1; month <= MONTHS_PER_YEAR; month += 1) {
    const periodStart = monthStart(2026, month);
    const periodEnd = monthEnd(2026, month);
    const existing = rent.rents.find(
      (entry) => entry.periodStart === periodStart,
    );
    const isSuppressed = rent.suppressedPeriods.some(
      (period) => period.startDate === periodStart,
    );
    const isPartial = rent.partialFirst && month === 1;

    if (existing || isSuppressed) {
      skipped.push({
        expectedRentId: existing?.id ?? null,
        periodEnd,
        periodStart,
        reason: existing ? 'existing' : 'suppressed',
      });
    } else {
      entries.push({
        amount:
          isPartial && typeof body.firstPeriodAmount === 'number'
            ? body.firstPeriodAmount
            : body.amount,
        dueDate: `${periodStart.slice(0, 8)}${dueDay}`,
        isPartial,
        periodEnd,
        periodStart,
      });
    }
  }

  return { entries, skipped };
}

function changePreview(rent: Rent, change: StoredChange) {
  const affected = rent.rents.filter(
    (entry) => entry.periodStart >= change.effectiveDate,
  );
  const hasActivity = (entry: StoredRent) =>
    remainingOf(rent, entry) !== entry.amount;
  const period = ({ amount, id, periodEnd, periodStart }: StoredRent) => ({
    amount,
    expectedRentId: id,
    periodEnd,
    periodStart,
  });

  return {
    previousAmount: 45_000,
    skipped: affected
      .filter(hasActivity)
      .map((entry) => ({ ...period(entry), reason: 'has_activity' })),
    updates: affected
      .filter((entry) => !hasActivity(entry))
      .map((entry) => ({ ...period(entry), newAmount: change.newAmount })),
  };
}

function negativeBalance(route: Route, current: number, resulting: number) {
  return route.fulfill({
    json: {
      error: {
        code: 'DEPOSIT_BALANCE_NEGATIVE',
        details: {
          balances: { currentBalance: current, resultingBalance: resulting },
          fields: [],
        },
        message: 'DEPOSIT_BALANCE_NEGATIVE',
      },
    },
    status: 409,
  });
}

interface RentContext {
  nextId: (prefix: string) => string;
  portfolio: Portfolio;
  rent: Rent;
}

/** Answers a request whose path has been split into its parts, or returns null. */
type RentHandler = (
  context: RentContext,
  request: MockRequest,
  parts: readonly string[],
) => Promise<void> | null;

function ledger(
  { portfolio, rent }: RentContext,
  route: Route,
  status = 200,
): Promise<void> {
  return data(route, ledgerOf(rent, portfolio), status);
}

function generateSchedule(
  context: RentContext,
  { body, route }: MockRequest,
): Promise<void> {
  const { nextId, portfolio, rent } = context;
  const generation = generationOf(rent, body);
  const schedule = Object.fromEntries(
    Object.entries(body).filter(([name]) => !name.endsWith('PeriodAmount')),
  );

  for (const entry of generation.entries) {
    rent.rents.push({
      amount: Number(entry.amount),
      dueDate: String(entry.dueDate),
      id: nextId('rent'),
      note: null,
      periodEnd: String(entry.periodEnd),
      periodStart: String(entry.periodStart),
    });
  }

  rent.rents.sort((first, second) =>
    first.periodStart.localeCompare(second.periodStart),
  );
  rent.schedule = { ...schedule, updatedAt: NOW };

  return data(route, { generation, ledger: ledgerOf(rent, portfolio) });
}

function schedule(
  context: RentContext,
  request: MockRequest,
  extra: string | undefined,
): Promise<void> {
  const { rent } = context;
  const { body, method, route } = request;

  if (extra === 'preview') return data(route, generationOf(rent, body));

  if (method !== 'PATCH') return generateSchedule(context, request);

  rent.schedule = { ...rent.schedule, automatic: body.automatic };

  return ledger(context, route);
}

// The rent endpoints of one contract: /contracts/:id/rent/...
function contractRent(
  context: RentContext,
  request: MockRequest,
  action: string | undefined,
  extra: string | undefined,
): Promise<void> | null {
  const { rent } = context;
  const { body, route, url } = request;

  switch (action) {
    case undefined:
      return ledger(context, route);
    case 'history':
      return listPage(route, rent.history);
    case 'allocation-suggestion':
      return data(route, suggest(rent, Number(url.searchParams.get('amount'))));
    case 'suppressed-periods':
      rent.suppressedPeriods = rent.suppressedPeriods.filter(
        (period) => period.startDate !== body.periodStart,
      );

      return ledger(context, route);
    case 'schedule':
      return schedule(context, request, extra);
    default:
      return null;
  }
}

type ContractCollection = (
  context: RentContext,
  request: MockRequest,
) => Promise<void>;

const addExpectedRent: ContractCollection = (context, { body, route }) => {
  const { nextId, rent } = context;

  if (rent.rents.some((entry) => entry.periodStart === body.periodStart)) {
    return error(route, 409, 'RENT_PERIOD_TAKEN');
  }

  rent.rents.push({ ...(body as unknown as StoredRent), id: nextId('rent') });

  return ledger(context, route, 201);
};

const addReceipt: ContractCollection = (context, { body, route }) => {
  const { allocations, ...fields } = body;

  context.rent.receipts.push({
    ...(fields as unknown as StoredReceipt),
    allocations: allocations as StoredReceipt['allocations'],
    id: context.nextId('receipt'),
  });

  return ledger(context, route, 201);
};

const addDepositMovement: ContractCollection = (context, { body, route }) => {
  const { rent } = context;
  const { confirmedBalance, ...fields } = body;
  const movement = {
    ...(fields as unknown as StoredMovement),
    id: context.nextId('deposit'),
  };
  const current = depositBalance(rent.movements);
  const resulting = depositBalance([...rent.movements, movement]);

  if (resulting < 0 && confirmedBalance !== resulting) {
    return negativeBalance(route, current, resulting);
  }

  rent.movements.push(movement);

  return ledger(context, route, 201);
};

const proposeChange: ContractCollection = (context, { body, route }) => {
  context.rent.changes.push({
    ...(body as unknown as StoredChange),
    id: context.nextId('change'),
    previousAmount: null,
    status: 'proposed',
  });

  return ledger(context, route, 201);
};

const CONTRACT_COLLECTIONS: Record<string, ContractCollection> = {
  'deposit-movements': addDepositMovement,
  'expected-rents': addExpectedRent,
  'rent-changes': proposeChange,
  'rent-receipts': addReceipt,
};

const rentOverview: RentHandler = (context, { path, route }) =>
  path === '/rent'
    ? listPage(route, [
        {
          contract: contractOf(context.portfolio),
          summary: summaryOf(context.rent),
        },
      ])
    : null;

const contractScoped: RentHandler = (context, request, parts) => {
  const [scope, contractId, resource, action, extra] = parts;

  if (scope !== 'contracts') return null;

  if (contractId !== SIGNED_CONTRACT_ID) {
    return error(request.route, 409, 'CONTRACT_NOT_SIGNED');
  }

  if (resource === 'rent') {
    return contractRent(context, request, action, extra);
  }

  const collection =
    resource === undefined ? undefined : CONTRACT_COLLECTIONS[resource];

  return collection ? collection(context, request) : null;
};

const reduction: RentHandler = (context, { body, route }, parts) => {
  const [resource, id, action] = parts;

  if (resource !== 'expected-rents' || action !== 'reductions') return null;

  context.rent.reductions.push({
    amount: Number(body.amount),
    expectedRentId: String(id),
    explanation: String(body.explanation),
    id: context.nextId('reduction'),
  });

  return ledger(context, route, 201);
};

const expectedRent: RentHandler = (context, { body, method, route }, parts) => {
  const [resource, id] = parts;
  const { rent } = context;

  if (resource !== 'expected-rents') return null;

  const entry = rent.rents.find((candidate) => candidate.id === id);

  if (!entry) return notFound(route);

  if (method === 'PATCH') {
    Object.assign(entry, body);

    return ledger(context, route);
  }

  if (remainingOf(rent, entry) !== entry.amount) {
    return error(route, 409, 'RENT_HAS_ACTIVITY');
  }

  rent.rents = rent.rents.filter((candidate) => candidate !== entry);
  rent.deletedPeriods.push({
    endDate: entry.periodEnd,
    expectedRentId: entry.id,
    startDate: entry.periodStart,
  });

  return noContent(route);
};

const removeReduction: RentHandler = (context, { route }, parts) => {
  const [resource, id] = parts;

  if (resource !== 'rent-reductions') return null;

  context.rent.reductions = context.rent.reductions.filter(
    (entry) => entry.id !== id,
  );

  return ledger(context, route);
};

const receipt: RentHandler = (context, { body, method, route }, parts) => {
  const [resource, id] = parts;
  const { rent } = context;

  if (resource !== 'rent-receipts') return null;

  const found = rent.receipts.find((candidate) => candidate.id === id);

  if (!found) return notFound(route);

  if (method === 'PATCH') {
    Object.assign(found, body);

    return ledger(context, route);
  }

  if (found.allocations.length > 0) {
    return error(route, 409, 'RECEIPT_ALLOCATED');
  }

  rent.receipts = rent.receipts.filter((candidate) => candidate !== found);

  return noContent(route);
};

const removeDepositMovement: RentHandler = (context, { route, url }, parts) => {
  const [resource, id] = parts;
  const { rent } = context;

  if (resource !== 'deposit-movements') return null;

  const remaining = rent.movements.filter((movement) => movement.id !== id);
  const resulting = depositBalance(remaining);
  const confirmed = url.searchParams.get('confirmedBalance');

  if (resulting < 0 && confirmed !== String(resulting)) {
    return negativeBalance(route, depositBalance(rent.movements), resulting);
  }

  rent.movements = remaining;

  return noContent(route);
};

const rentChange: RentHandler = (context, { body, route }, parts) => {
  const [resource, id, action] = parts;
  const { rent } = context;

  if (resource !== 'rent-changes') return null;

  const change = rent.changes.find((candidate) => candidate.id === id);

  if (!change) return notFound(route);

  if (action === 'preview') return data(route, changePreview(rent, change));

  if (action === 'apply') {
    const ids = body.expectedRentIds as string[];

    for (const entry of rent.rents) {
      if (ids.includes(entry.id)) entry.amount = change.newAmount;
    }

    change.status = 'applied';
    change.previousAmount = 45_000;
  } else if (action === 'cancel') {
    change.status = 'cancelled';
  }

  return ledger(context, route);
};

const RENT_HANDLERS: readonly RentHandler[] = [
  rentOverview,
  contractScoped,
  reduction,
  expectedRent,
  removeReduction,
  receipt,
  removeDepositMovement,
  rentChange,
];

function answerRent(context: RentContext, request: MockRequest): Promise<void> {
  const path = request.path.replace(/^\/accounts\/[^/]+/, '');
  const parts = path.split('/').filter((part) => part !== '');
  const scoped = { ...request, path };

  for (const handler of RENT_HANDLERS) {
    const answer = handler(context, scoped, parts);

    if (answer !== null) return answer;
  }

  return request.route.fallback();
}

// Answers the rent endpoints of contract-1. Register it after mockContracts so that it takes these paths.
export async function mockRent(
  page: Page,
  rent: Rent,
  portfolio: Portfolio,
): Promise<void> {
  const context = { nextId: idSequence(), portfolio, rent };

  await page.route(RENT_ROUTE, (route) => {
    const request = readRequest(route);

    rent.requests.push({
      body: request.body,
      key: request.key,
      method: request.method,
      path: request.path.replace(/^\/accounts\/[^/]+/, ''),
    });

    return queuedFailure(rent, request) ?? answerRent(context, request);
  });
}
