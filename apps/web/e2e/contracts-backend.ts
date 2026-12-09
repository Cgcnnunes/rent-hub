import type { Page, Route } from '@playwright/test';
import { MillisecondsPerEnum } from '@rent-hub/contracts';

import { error } from './backend';
import { OTHER_TENANT_ID, PROPERTY_ID, TENANT_ID } from './portfolio-backend';
import type { Portfolio } from './portfolio-backend';

const NOW = '2026-12-08T12:00:00.000Z';
const CONTRACT_PATH =
  /^\/accounts\/[^/]+\/contracts(?:\/([^/]+))?(?:\/([^/]+))?(?:\/([^/]+))?$/;
export const SIGNED_CONTRACT_ID = 'contract-1';
export const DRAFT_CONTRACT_ID = 'contract-2';
export const ENDED_CONTRACT_ID = 'contract-3';
export const ROOM_ID = 'room-1';
// The browser clock of the contract tests: contract-1 is running and contract-2 has not started.
export const TODAY = new Date(NOW);

type Fields = Record<string, unknown>;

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
      state:
        signed && nonRenewal
          ? 'non_renewal_recorded'
          : isPending
            ? 'upcoming'
            : 'none',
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

// Answers the contract endpoints. Register it after mockApi so that it takes these paths.
export async function mockContracts(
  page: Page,
  contracts: Contracts,
  portfolio: Portfolio,
): Promise<void> {
  let sequence = 0;

  const answer = (route: Route, entry: StoredContract, status = 200) =>
    route.fulfill({ json: { data: contract(entry, portfolio) }, status });

  await page.route(/\/api\/v1\/accounts\/[^/]+\/contracts/, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace('/api/v1', '');
    const method = request.method();
    const body = (request.postDataJSON() ?? {}) as Fields;
    const [, contractId, action, part] = CONTRACT_PATH.exec(path) ?? [];

    contracts.requests.push({ body, method, path });

    if (!contractId && method === 'GET') {
      const propertyId = url.searchParams.get('propertyId');

      return route.fulfill({
        json: {
          data: contracts.contracts
            .filter(
              (entry) => propertyId === null || entry.propertyId === propertyId,
            )
            .map((entry) => contract(entry, portfolio)),
          page: { nextCursor: null },
        },
      });
    }

    if (!contractId) {
      if (!Array.isArray(body.tenantIds) || body.tenantIds.length === 0) {
        return error(route, 422, 'VALIDATION_FAILED', ['tenantIds']);
      }

      sequence += 1;

      const created = {
        ...stored(`contract-new-${sequence}`, {
          endDate: String(body.endDate),
          startDate: String(body.startDate),
        }),
        ...body,
      } as StoredContract;

      contracts.contracts.push(created);

      return answer(route, created, 201);
    }

    const found = contracts.contracts.find((entry) => entry.id === contractId);

    if (!found) return error(route, 404, 'NOT_FOUND');

    const currentEndDate = found.periods.at(-1)?.endDate ?? found.endDate;

    if (action === 'sign') {
      if (contracts.signConflicts.length > 0) {
        return route.fulfill({
          json: {
            error: {
              code: 'CONTRACT_CONFLICT',
              details: {
                conflicts: contracts.signConflicts.map((period) => ({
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
      }

      found.signed = true;
    } else if (action === 'return-to-draft') {
      found.signed = false;
    } else if (action === 'cancel') {
      found.cancelledAt = NOW;
    } else if (action === 'early-end') {
      found.earlyEndDate = method === 'PUT' ? String(body.date) : null;
    } else if (action === 'non-renewal') {
      found.nonRenewal =
        method === 'PUT'
          ? {
              intendedEndDate: String(body.intendedEndDate),
              noticeSentDate: String(body.noticeSentDate),
            }
          : null;
    } else if (action === 'renewals' && part === 'latest') {
      found.periods.pop();
    } else if (action === 'renewals') {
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

      return answer(route, found, 201);
    } else if (method === 'DELETE') {
      contracts.contracts = contracts.contracts.filter(
        (entry) => entry !== found,
      );

      return route.fulfill({ status: 204 });
    } else if (method === 'PATCH') {
      Object.assign(found, body);
    }

    return answer(route, found);
  });
}
