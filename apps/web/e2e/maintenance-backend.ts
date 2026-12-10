import type { Page } from '@playwright/test';

import {
  data,
  idSequence,
  listPage,
  notFound,
  queuedFailure,
  readRequest,
  recordItem,
  recordOf,
  textOrNull,
} from './mock-route';
import type { Failure, MockRequest, RecordedRequest } from './mock-route';
import { REPAIR_ID } from './expenses-backend';
import type { Expenses } from './expenses-backend';
import { ARCHIVED_PROPERTY_ID, PROPERTY_ID } from './portfolio-backend';
import { NOW } from './fixtures';

const MAINTENANCE_ROUTE =
  /\/api\/v1\/accounts\/[^/]+\/(?:properties\/[^/]+\/)?maintenance/;
const MAINTENANCE_PATH =
  /^\/accounts\/[^/]+\/(?:properties\/([^/]+)\/)?maintenance(?:\/([^/]+))?(?:\/expenses\/([^/]+))?$/;
export const TAP_ID = 'maintenance-1';
export const PAINT_ID = 'maintenance-2';
export const HEATER_ID = 'maintenance-3';
export const GATE_ID = 'maintenance-4';

interface StoredMaintenance {
  completedDate: string | null;
  createdAt: string;
  currency: string;
  description: string | null;
  estimatedAmount: number | null;
  // The expenses linked as actual costs.
  expenseIds: string[];
  id: string;
  plannedDate: string | null;
  propertyId: string;
  reportedDate: string;
  status: string;
  title: string;
  updatedAt: string;
}

export interface MaintenanceRecords {
  // Answers the next change with this error instead of applying it.
  failNext: Failure | null;
  // Answers as for a member who cannot read expenses.
  hideCosts: boolean;
  records: StoredMaintenance[];
  requests: RecordedRequest[];
}

function stored(
  id: string,
  propertyId: string,
  title: string,
  status: string,
  reportedDate: string,
  rest: Partial<StoredMaintenance> = {},
): StoredMaintenance {
  return {
    completedDate: null,
    createdAt: NOW,
    currency: 'EUR',
    description: null,
    estimatedAmount: null,
    expenseIds: [],
    id,
    plannedDate: null,
    propertyId,
    reportedDate,
    status,
    title,
    updatedAt: NOW,
    ...rest,
  };
}

export function createMaintenance(): MaintenanceRecords {
  return {
    failNext: null,
    hideCosts: false,
    records: [
      stored(
        TAP_ID,
        PROPERTY_ID,
        'Torneira da cozinha a pingar',
        'open',
        '2026-12-02',
        { description: 'O inquilino avisou por telefone.' },
      ),
      stored(
        PAINT_ID,
        PROPERTY_ID,
        'Pintar a sala',
        'in_progress',
        '2026-11-20',
        {
          estimatedAmount: 20_000,
          plannedDate: '2026-12-15',
        },
      ),
      stored(
        HEATER_ID,
        PROPERTY_ID,
        'Esquentador novo',
        'completed',
        '2026-10-03',
        { completedDate: '2026-10-10', expenseIds: [REPAIR_ID] },
      ),
      stored(
        GATE_ID,
        ARCHIVED_PROPERTY_ID,
        'Trocar o portão',
        'cancelled',
        '2026-09-14',
      ),
    ],
    requests: [],
  };
}

interface MaintenanceContext {
  expenses: Expenses;
  maintenance: MaintenanceRecords;
  nextId: (prefix: string) => string;
}

// A record as the API answers it, with its linked expenses and their sum.
function present(
  { expenses, maintenance }: MaintenanceContext,
  record: StoredMaintenance,
) {
  const { expenseIds, ...rest } = record;

  const linked = expenses.expenses.filter((expense) =>
    expenseIds.includes(expense.id),
  );

  return {
    ...rest,
    actualAmount: maintenance.hideCosts
      ? null
      : linked.reduce((sum, expense) => sum + expense.amount, 0),
    expenses: maintenance.hideCosts ? null : linked,
  };
}

function maintenanceList(
  context: MaintenanceContext,
  { route, url }: MockRequest,
  propertyId: string | undefined,
): Promise<void> {
  const status = url.searchParams.get('status');
  const property = propertyId ?? url.searchParams.get('propertyId');

  return listPage(
    route,
    context.maintenance.records
      .filter(
        (record) =>
          (status === null || record.status === status) &&
          (property === null || record.propertyId === property),
      )
      .sort((first, second) =>
        second.reportedDate.localeCompare(first.reportedDate),
      )
      .map((record) => present(context, record)),
  );
}

function reportMaintenance(
  context: MaintenanceContext,
  { body, route }: MockRequest,
  propertyId: string | undefined,
): Promise<void> {
  const created = stored(
    context.nextId('maintenance'),
    propertyId ?? '',
    String(body.title),
    'open',
    String(body.reportedDate),
    {
      description: textOrNull(body, 'description'),
      estimatedAmount:
        typeof body.estimatedAmount === 'number' ? body.estimatedAmount : null,
      plannedDate: textOrNull(body, 'plannedDate'),
    },
  );

  context.maintenance.records.push(created);

  return data(route, present(context, created), 201);
}

function answerMaintenance(
  context: MaintenanceContext,
  request: MockRequest,
): Promise<void> {
  const [, propertyId, maintenanceId, expenseId] =
    MAINTENANCE_PATH.exec(request.path) ?? [];

  if (maintenanceId === undefined) {
    return request.method === 'GET'
      ? maintenanceList(context, request, propertyId)
      : reportMaintenance(context, request, propertyId);
  }

  const { maintenance } = context;
  const found = maintenance.records.find(
    (record) => record.id === maintenanceId,
  );

  if (!found) return notFound(request.route);

  if (expenseId !== undefined) {
    found.expenseIds =
      request.method === 'PUT'
        ? [...new Set([...found.expenseIds, expenseId])]
        : found.expenseIds.filter((id) => id !== expenseId);

    return data(request.route, present(context, found));
  }

  return recordItem(request, found, {
    // Only a completed record has a completion date.
    changed: (record) => {
      if (record.status !== 'completed') record.completedDate = null;
    },
    present: (record) => present(context, record),
    remove: () => {
      maintenance.records = maintenance.records.filter(
        (record) => record !== found,
      );
    },
  });
}

// Answers the maintenance endpoints. Register it last so that it takes these paths.
export async function mockMaintenance(
  page: Page,
  maintenance: MaintenanceRecords,
  expenses: Expenses,
): Promise<void> {
  const context = { expenses, maintenance, nextId: idSequence() };

  await page.route(MAINTENANCE_ROUTE, (route) => {
    const request = readRequest(route);

    maintenance.requests.push(recordOf(request));

    return (
      queuedFailure(maintenance, request) ?? answerMaintenance(context, request)
    );
  });
}
