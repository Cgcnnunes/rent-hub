import type { Page, Route } from '@playwright/test';
import { MillisecondsPerEnum, RenewalStateEnum } from '@rent-hub/contracts';
import type { RenewalState } from '@rent-hub/contracts';

import {
  data,
  error,
  idSequence,
  listPage,
  noContent,
  notFound,
  readRequest,
} from './mock-route';
import type { MockRequest } from './mock-route';
import { OTHER_TENANT_ID, PROPERTY_ID, TENANT_ID } from './portfolio-backend';
import type { Portfolio } from './portfolio-backend';
import { NOW } from './fixtures';

const CONTRACT_PATH =
  /^\/accounts\/[^/]+\/contracts(?:\/([^/]+))?(?:\/([^/]+))?(?:\/([^/]+))?$/;
export const SIGNED_CONTRACT_ID = 'contract-1';
export const DRAFT_CONTRACT_ID = 'contract-2';
export const ENDED_CONTRACT_ID = 'contract-3';
export const ROOM_ID = 'room-1';
// The browser clock of the contract tests: contract-1 is running and contract-2 has not started.
export const TODAY = new Date(NOW);

interface Period {
  endDate: string;
  startDate: string;
}

interface StoredContract {
  cancelledAt: string | null;
  children: number | null;
  depositAmount: number | null;
  earlyEndDate: string | null;
  endDate: string;
  id: string;
  nonRenewal: { intendedEndDate: string; noticeSentDate: string } | null;
  noticeDeadline: string | null;
  noticeReminderDays: number[];
  otherAdults: number | null;
  periods: (Period & { confirmedAt: string; sequence: number })[];
  pets: string;
  propertyId: string;
  renewalMonths: number | null;
  rentAmount: number | null;
  rentFrequency: string | null;
  roomId: string | null;
  signed: boolean;
  startDate: string;
  tenantIds: string[];
}

export interface Contracts {
  contracts: StoredContract[];
  requests: { body: unknown; method: string; path: string }[];
  // Periods that make the next signature fail with a conflict.
  signConflicts: Period[];
}

function stored(
  id: string,
  values: Partial<StoredContract> & Period,
): StoredContract {
  return {
    cancelledAt: null,
    children: null,
    depositAmount: null,
    earlyEndDate: null,
    id,
    nonRenewal: null,
    noticeDeadline: null,
    noticeReminderDays: [60, 30, 7],
    otherAdults: null,
    periods: [],
    pets: 'unknown',
    propertyId: PROPERTY_ID,
    renewalMonths: null,
    rentAmount: null,
    rentFrequency: null,
    roomId: null,
    signed: false,
    tenantIds: [TENANT_ID],
    ...values,
  };
}

export function createContracts(): Contracts {
  return {
    contracts: [
      stored(SIGNED_CONTRACT_ID, {
        depositAmount: 90_000,
        endDate: '2026-12-31',
        noticeDeadline: '2026-09-01',
        renewalMonths: 12,
        rentAmount: 45_000,
        rentFrequency: 'monthly',
        roomId: ROOM_ID,
        signed: true,
        startDate: '2026-01-01',
      }),
      stored(DRAFT_CONTRACT_ID, {
        endDate: '2028-01-31',
        startDate: '2027-02-01',
        tenantIds: [OTHER_TENANT_ID],
      }),
      stored(ENDED_CONTRACT_ID, {
        endDate: '2024-12-31',
        signed: true,
        startDate: '2024-01-01',
      }),
    ],
    requests: [],
    signConflicts: [],
  };
}

function addDays(date: string, days: number): string {
  return new Date(
    Date.parse(`${date}T00:00:00Z`) + days * MillisecondsPerEnum.DAY,
  )
    .toISOString()
    .slice(0, 10);
}

function addMonths(date: string, months: number): string {
  const value = new Date(`${date}T00:00:00Z`);

  value.setUTCMonth(value.getUTCMonth() + months);

  return value.toISOString().slice(0, 10);
}

function contract(entry: StoredContract, portfolio: Portfolio) {
  const today = NOW.slice(0, 10);
  const currentEndDate = entry.periods.at(-1)?.endDate ?? entry.endDate;
  const effectiveEndDate = entry.earlyEndDate ?? currentEndDate;
  const property = portfolio.properties.find(
    (candidate) => candidate.id === entry.propertyId,
  );
  const room = property?.rooms.find(
    (candidate) => candidate.id === entry.roomId,
  );
  const isPending =
    entry.signed &&
    entry.cancelledAt === null &&
    entry.renewalMonths !== null &&
    entry.earlyEndDate === null &&
    entry.nonRenewal === null;
  const proposedStart = addDays(currentEndDate, 1);
  let status = 'draft';

  if (entry.cancelledAt !== null) status = 'cancelled';
  else if (entry.signed && entry.earlyEndDate && today > entry.earlyEndDate)
    status = 'ended_early';
  else if (entry.signed && today > currentEndDate) status = 'ended';
  else if (entry.signed) status = 'signed';

  const { nonRenewal, propertyId, roomId, signed, tenantIds, ...fields } =
    entry;

  return {
    ...fields,
    createdAt: NOW,
    currency: 'EUR',
    currentEndDate,
    effectiveEndDate,
    // The mock does not work out reminder dates.
    noticeReminders: [],
    property: { id: propertyId, name: property?.fields.name ?? null },
    renewal: {
      nonRenewal: signed ? nonRenewal : null,
      proposed:
        isPending && entry.renewalMonths !== null
          ? {
              endDate: addDays(
                addMonths(proposedStart, entry.renewalMonths),
                -1,
              ),
              startDate: proposedStart,
            }
          : null,
      state: renewalState(signed && nonRenewal !== null, isPending),
    },
    room: roomId === null ? null : { id: roomId, name: room?.name ?? null },
    signedAt: signed ? NOW : null,
    signers: tenantIds.map((id) => ({
      id,
      name:
        portfolio.tenants.find((tenant) => tenant.id === id)?.fields.name ??
        null,
    })),
    status,
    updatedAt: NOW,
  };
}

interface ContractsContext {
  contracts: Contracts;
  nextId: (prefix: string) => string;
  portfolio: Portfolio;
}

type ContractAction = (
  context: ContractsContext,
  request: MockRequest,
  found: StoredContract,
  part: string | undefined,
) => Promise<void>;

function answerContract(
  { portfolio }: ContractsContext,
  route: Route,
  entry: StoredContract,
  status = 200,
): Promise<void> {
  return data(route, contract(entry, portfolio), status);
}

function contractList(
  { contracts, portfolio }: ContractsContext,
  { route, url }: MockRequest,
): Promise<void> {
  const propertyId = url.searchParams.get('propertyId');

  return listPage(
    route,
    contracts.contracts
      .filter((entry) => propertyId === null || entry.propertyId === propertyId)
      .map((entry) => contract(entry, portfolio)),
  );
}

function createContract(
  context: ContractsContext,
  { body, route }: MockRequest,
): Promise<void> {
  if (!Array.isArray(body.tenantIds) || body.tenantIds.length === 0) {
    return error(route, 422, 'VALIDATION_FAILED', ['tenantIds']);
  }

  const created = {
    ...stored(context.nextId('contract'), {
      endDate: String(body.endDate),
      startDate: String(body.startDate),
    }),
    ...body,
  } as StoredContract;

  context.contracts.contracts.push(created);

  return answerContract(context, route, created, 201);
}

const sign: ContractAction = (context, { route }, found) => {
  const conflicts = context.contracts.signConflicts;

  if (conflicts.length === 0) {
    found.signed = true;

    return answerContract(context, route, found);
  }

  return route.fulfill({
    json: {
      error: {
        code: 'CONTRACT_CONFLICT',
        details: {
          conflicts: conflicts.map((period) => ({
            ...period,
            contractId: SIGNED_CONTRACT_ID,
            pendingRenewal: false,
            roomId: null,
          })),
          fields: [],
        },
        message: 'CONTRACT_CONFLICT',
      },
    },
    status: 409,
  });
};

const returnToDraft: ContractAction = (context, { route }, found) => {
  found.signed = false;

  return answerContract(context, route, found);
};

const cancel: ContractAction = (context, { route }, found) => {
  found.cancelledAt = NOW;

  return answerContract(context, route, found);
};

const earlyEnd: ContractAction = (context, { body, method, route }, found) => {
  found.earlyEndDate = method === 'PUT' ? String(body.date) : null;

  return answerContract(context, route, found);
};

const nonRenewal: ContractAction = (
  context,
  { body, method, route },
  found,
) => {
  found.nonRenewal =
    method === 'PUT'
      ? {
          intendedEndDate: String(body.intendedEndDate),
          noticeSentDate: String(body.noticeSentDate),
        }
      : null;

  return answerContract(context, route, found);
};

const renewals: ContractAction = (context, { body, route }, found, part) => {
  if (part === 'latest') {
    found.periods.pop();

    return answerContract(context, route, found);
  }

  const currentEndDate = found.periods.at(-1)?.endDate ?? found.endDate;
  const startDate = addDays(currentEndDate, 1);

  found.periods.push({
    confirmedAt: NOW,
    endDate: addDays(addMonths(startDate, found.renewalMonths ?? 0), -1),
    sequence: found.periods.length + 1,
    startDate,
  });

  found.noticeDeadline =
    typeof body.noticeDeadline === 'string' ? body.noticeDeadline : null;

  if (body.renewalMonths === null) found.renewalMonths = null;

  return answerContract(context, route, found, 201);
};

const CONTRACT_ACTIONS: Record<string, ContractAction> = {
  cancel,
  'early-end': earlyEnd,
  'non-renewal': nonRenewal,
  renewals,
  'return-to-draft': returnToDraft,
  sign,
};

function contractItem(
  context: ContractsContext,
  request: MockRequest,
  found: StoredContract,
  action: string | undefined,
  part: string | undefined,
): Promise<void> {
  const { body, method, route } = request;
  const handler = action === undefined ? undefined : CONTRACT_ACTIONS[action];

  if (handler) return handler(context, request, found, part);

  if (method === 'DELETE') {
    context.contracts.contracts = context.contracts.contracts.filter(
      (entry) => entry !== found,
    );

    return noContent(route);
  }

  if (method === 'PATCH') Object.assign(found, body);

  return answerContract(context, route, found);
}

function answerContracts(
  context: ContractsContext,
  request: MockRequest,
): Promise<void> {
  const [, contractId, action, part] = CONTRACT_PATH.exec(request.path) ?? [];

  if (!contractId) {
    return request.method === 'GET'
      ? contractList(context, request)
      : createContract(context, request);
  }

  const found = context.contracts.contracts.find(
    (entry) => entry.id === contractId,
  );

  return found
    ? contractItem(context, request, found, action, part)
    : notFound(request.route);
}

// Answers the contract endpoints. Register it after mockApi so that it takes these paths.
export async function mockContracts(
  page: Page,
  contracts: Contracts,
  portfolio: Portfolio,
): Promise<void> {
  const context = { contracts, nextId: idSequence(), portfolio };

  await page.route(/\/api\/v1\/accounts\/[^/]+\/contracts/, (route) => {
    const request = readRequest(route);

    contracts.requests.push({
      body: request.body,
      method: request.method,
      path: request.path,
    });

    return answerContracts(context, request);
  });
}

function renewalState(declined: boolean, isPending: boolean): RenewalState {
  if (declined) return RenewalStateEnum.NON_RENEWAL_RECORDED;

  return isPending ? RenewalStateEnum.UPCOMING : RenewalStateEnum.NONE;
}
