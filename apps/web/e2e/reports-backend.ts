import type { Page } from '@playwright/test';

import { USER_ID } from './backend';
import { SIGNED_CONTRACT_ID } from './contracts-backend';
import { data, error, readRequest, recordOf } from './mock-route';
import type { RecordedRequest } from './mock-route';
import { PROPERTY_ID, PROPERTY_NAME } from './portfolio-backend';

const REPORTS_ROUTE = /\/api\/v1\/accounts\/[^/]+\/(?:reports\/|activity)/;
const REPORT_PATH = /^\/accounts\/[^/]+\/reports\/([a-z]+)$/;

export const THIS_YEAR = 2026;
export const OLDER_CURSOR = 'older-page';

const MONTHLY_RENT = 50_000;
const FEBRUARY_REDUCTION = 5_000;
const OVERDUE_AMOUNT = 65_000;
const MONTHS = 12;
const FEBRUARY = 2;
const DECEMBER = 12;
const MONTH_DIGITS = 2;

const PROPERTY = { id: PROPERTY_ID, name: PROPERTY_NAME };
const ROOM = { id: 'room-2', name: 'Quarto verde' };

export interface Reports {
  activity: Record<string, unknown>[];
  // Answers the next report request with this status instead of the report.
  failNext: number | null;
  olderActivity: Record<string, unknown>[];
  overdue: Record<string, unknown>[];
  gaps: Record<string, unknown>[];
  requests: RecordedRequest[];
}

function monthOf(year: number, month: number): string {
  return `${year}-${String(month).padStart(MONTH_DIGITS, '0')}`;
}

// Rent of every month: a reduction in February, December still unpaid this year.
function rentMonth(year: number, month: number) {
  const reductions = month === FEBRUARY ? FEBRUARY_REDUCTION : 0;

  const unpaid = year === THIS_YEAR && month === DECEMBER;

  return {
    month: monthOf(year, month),
    netRentDue: MONTHLY_RENT - reductions,
    originalRent: MONTHLY_RENT,
    received: unpaid ? 0 : MONTHLY_RENT - reductions,
    reductions,
  };
}

function sum(items: Record<string, unknown>[], key: string): number {
  return items.reduce((total, item) => total + Number(item[key]), 0);
}

function paymentReport(reports: Reports, year: number) {
  const months = Array.from({ length: MONTHS }, (_, index) =>
    rentMonth(year, index + 1),
  );

  return {
    currency: 'EUR',
    gaps: year === THIS_YEAR ? reports.gaps : [],
    months,
    overdue: reports.overdue,
    overdueTotal: sum(reports.overdue, 'remainingAmount'),
    totals: {
      netRentDue: sum(months, 'netRentDue'),
      originalRent: sum(months, 'originalRent'),
      received: sum(months, 'received'),
      reductions: sum(months, 'reductions'),
    },
    year,
  };
}

function expenseReport(year: number) {
  const spent = year === THIS_YEAR;

  const categories = [
    { category: 'condominium', total: spent ? 96_000 : 0 },
    { category: 'insurance', total: 0 },
    { category: 'maintenance', total: spent ? 125_000 : 0 },
    { category: 'other', total: 0 },
    { category: 'taxes', total: spent ? 69_000 : 0 },
    { category: 'utilities', total: 0 },
  ];

  return {
    categories,
    currency: 'EUR',
    months: Array.from({ length: MONTHS }, (_, index) => ({
      month: monthOf(year, index + 1),
      total: 0,
    })),
    total: categories.reduce((total, entry) => total + entry.total, 0),
    year,
  };
}

function portfolioReport(year: number) {
  return {
    properties: [
      {
        activeContracts: 2,
        archived: false,
        contractsEnding: 0,
        contractsStarting: 1,
        id: PROPERTY_ID,
        name: PROPERTY_NAME,
        roomCount: 3,
      },
      {
        activeContracts: 0,
        archived: true,
        contractsEnding: 1,
        contractsStarting: 0,
        id: 'property-old',
        name: 'Casa do Largo',
        roomCount: 0,
      },
    ],
    year,
  };
}

function entry(
  id: string,
  action: string,
  resourceType: string,
  occurredAt: string,
  rest: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    action,
    actorUserId: USER_ID,
    area: 'payments',
    id,
    occurredAt,
    resourceId: `${id}-resource`,
    resourceType,
    ...rest,
  };
}

export function createReports(): Reports {
  return {
    activity: [
      entry('a1', 'created', 'rent_receipt', '2026-12-08T10:42:00.000Z'),
      entry('a2', 'updated', 'contract', '2026-12-08T09:15:00.000Z', {
        actorUserId: 'user-2',
        area: 'contracts',
      }),
      entry('a3', 'created', 'expense', '2026-12-07T18:03:00.000Z', {
        area: 'expenses',
      }),
      entry('a4', 'purged', 'property', '2026-12-07T08:47:00.000Z', {
        actorUserId: null,
        area: 'properties',
      }),
    ],
    failNext: null,
    gaps: [
      {
        contractId: SIGNED_CONTRACT_ID,
        endDate: '2026-03-31',
        property: PROPERTY,
        room: ROOM,
        startDate: '2026-03-01',
      },
    ],
    olderActivity: [
      entry('a5', 'signed', 'contract', '2026-11-20T15:30:00.000Z', {
        area: 'contracts',
      }),
      entry(
        'a6',
        'account_settings_changed',
        'account',
        '2026-11-20T09:00:00.000Z',
        {
          area: null,
        },
      ),
      entry('a7', 'something_new', 'gadget', '2026-11-19T09:00:00.000Z', {
        actorUserId: 'user-2',
        area: 'documents',
      }),
    ],
    overdue: [
      {
        contractId: SIGNED_CONTRACT_ID,
        dueDate: '2026-12-01',
        expectedRentId: 'rent-1',
        property: PROPERTY,
        remainingAmount: OVERDUE_AMOUNT,
        room: null,
      },
    ],
    requests: [],
  };
}

const REPORTS: Record<string, (reports: Reports, year: number) => unknown> = {
  expenses: (_, year) => expenseReport(year),
  payments: paymentReport,
  portfolio: (_, year) => portfolioReport(year),
};

// Answers the report and activity endpoints; the activity has two pages.
export async function mockReports(page: Page, reports: Reports): Promise<void> {
  await page.route(REPORTS_ROUTE, (route) => {
    const request = readRequest(route);

    reports.requests.push(recordOf(request));

    if (reports.failNext !== null) {
      const status = reports.failNext;

      reports.failNext = null;

      return error(route, status, 'INTERNAL_ERROR');
    }

    const [, report] = REPORT_PATH.exec(request.path) ?? [];

    if (report === undefined) {
      const older = request.url.searchParams.get('cursor') === OLDER_CURSOR;

      return route.fulfill({
        json: {
          data: older ? reports.olderActivity : reports.activity,
          page: { nextCursor: older ? null : OLDER_CURSOR },
        },
      });
    }

    const year = Number(request.url.searchParams.get('year'));

    return data(route, REPORTS[report]?.(reports, year) ?? null);
  });
}
