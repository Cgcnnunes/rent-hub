import type { Page } from '@playwright/test';

import { error } from './backend';
import { REPAIR_ID } from './expenses-backend';
import type { Expenses } from './expenses-backend';
import { ARCHIVED_PROPERTY_ID, PROPERTY_ID } from './portfolio-backend';

const MAINTENANCE_ROUTE =
  /\/api\/v1\/accounts\/[^/]+\/(?:properties\/[^/]+\/)?maintenance/;
const MAINTENANCE_PATH =
  /^\/accounts\/[^/]+\/(?:properties\/([^/]+)\/)?maintenance(?:\/([^/]+))?(?:\/expenses\/([^/]+))?$/;
const NOW = '2026-12-08T12:00:00.000Z';

export const TAP_ID = 'maintenance-1';
export const PAINT_ID = 'maintenance-2';
export const HEATER_ID = 'maintenance-3';
export const GATE_ID = 'maintenance-4';

type Fields = Record<string, unknown>;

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
  failNext: { code: string; fields?: string[]; status: number } | null;
  // Answers as for a member who cannot read expenses.
  hideCosts: boolean;
  records: StoredMaintenance[];
  requests: {
    body: Fields | null;
    method: string;
    path: string;
    query: string;
  }[];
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

// Answers the maintenance endpoints. Register it last so that it takes these paths.
export async function mockMaintenance(
  page: Page,
  maintenance: MaintenanceRecords,
  expenses: Expenses,
): Promise<void> {
  let sequence = 0;

  // A record as the API answers it, with its linked expenses and their sum.
  const answer = (record: StoredMaintenance) => {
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
  };

  await page.route(MAINTENANCE_ROUTE, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace('/api/v1', '');
    const method = request.method();
    const [, propertyId, maintenanceId, expenseId] =
      MAINTENANCE_PATH.exec(path) ?? [];

    maintenance.requests.push({
      body: (request.postDataJSON() ?? null) as Fields | null,
      method,
      path,
      query: url.search,
    });

    if (method !== 'GET' && maintenance.failNext) {
      const { code, fields, status } = maintenance.failNext;

      maintenance.failNext = null;

      return error(route, status, code, fields);
    }

    if (maintenanceId === undefined && method === 'GET') {
      const status = url.searchParams.get('status');
      const property = propertyId ?? url.searchParams.get('propertyId');

      return route.fulfill({
        json: {
          data: maintenance.records
            .filter(
              (record) =>
                (status === null || record.status === status) &&
                (property === null || record.propertyId === property),
            )
            .sort((first, second) =>
              second.reportedDate.localeCompare(first.reportedDate),
            )
            .map(answer),
          page: { nextCursor: null },
        },
      });
    }

    if (maintenanceId === undefined) {
      const fields = request.postDataJSON() as Fields;

      sequence += 1;

      const created = stored(
        `maintenance-new-${sequence}`,
        propertyId ?? '',
        String(fields.title),
        'open',
        String(fields.reportedDate),
        {
          description:
            typeof fields.description === 'string' ? fields.description : null,
          estimatedAmount:
            typeof fields.estimatedAmount === 'number'
              ? fields.estimatedAmount
              : null,
          plannedDate:
            typeof fields.plannedDate === 'string' ? fields.plannedDate : null,
        },
      );

      maintenance.records.push(created);

      return route.fulfill({ json: { data: answer(created) }, status: 201 });
    }

    const found = maintenance.records.find(
      (record) => record.id === maintenanceId,
    );

    if (!found) return error(route, 404, 'NOT_FOUND');

    if (expenseId !== undefined) {
      found.expenseIds =
        method === 'PUT'
          ? [...new Set([...found.expenseIds, expenseId])]
          : found.expenseIds.filter((id) => id !== expenseId);

      return route.fulfill({ json: { data: answer(found) } });
    }

    if (method === 'DELETE') {
      maintenance.records = maintenance.records.filter(
        (record) => record !== found,
      );

      return route.fulfill({ status: 204 });
    }

    if (method === 'PATCH') {
      Object.assign(found, request.postDataJSON() as Fields, {
        updatedAt: NOW,
      });

      // Only a completed record has a completion date.
      if (found.status !== 'completed') found.completedDate = null;
    }

    return route.fulfill({ json: { data: answer(found) } });
  });
}
