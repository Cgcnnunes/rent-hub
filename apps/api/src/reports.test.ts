import { describe, expect, it } from 'vitest';

import {
  RENT,
  RENT_PERIODS,
  TEST_HOUSE,
  useRentTest,
  viewerOnly,
} from './testing/index.ts';
import type { TestUser } from './testing/index.ts';

// The harness clock starts on 2026-03-01; the contract runs through 2026 and is paid monthly.
const { FEBRUARY, JANUARY, MARCH } = RENT_PERIODS;

const REDUCTION = 5000;
const PART = 30_000;
const CREDIT = 10_000;

interface Figures {
  month?: string;
  netRentDue: number;
  originalRent: number;
  received: number;
  reductions: number;
}

interface Place {
  property: { id: string; name: string | null };
}

interface PaymentReport {
  gaps: ({ endDate: string; startDate: string } & Place)[];
  months: Figures[];
  overdue: ({ dueDate: string; remainingAmount: number } & Place)[];
  overdueTotal: number;
  totals: Figures;
  year: number;
}

interface ExpenseReport {
  categories: { category: string; total: number }[];
  months: { month: string; total: number }[];
  total: number;
}

interface PortfolioReport {
  properties: {
    activeContracts: number;
    archived: boolean;
    contractsEnding: number;
    contractsStarting: number;
    name: string;
    roomCount: number;
  }[];
}

function figures(
  originalRent: number,
  reductions: number,
  received: number,
): Figures {
  return {
    netRentDue: originalRent - reductions,
    originalRent,
    received,
    reductions,
  };
}

describe('reports', () => {
  const rentTest = useRentTest({ rentAmount: RENT, rentFrequency: 'monthly' });

  const { created, data, expectedRent, get, join, send, status } = rentTest.api;

  function report<Report>(
    name: string,
    query: string,
    user?: TestUser,
  ): Promise<Report> {
    return data(get(`/reports/${name}${query}`, user));
  }

  function expected(body: typeof MARCH): Promise<string> {
    return expectedRent(rentTest.setup().contractId, body);
  }

  function receive(
    amount: number,
    receivedDate: string,
    allocations: { amount: number; expectedRentId: string }[] = [],
  ): Promise<Response> {
    const { contractId } = rentTest.setup();

    return send('POST', `/contracts/${contractId}/rent-receipts`, {
      allocations,
      amount,
      receivedDate,
    });
  }

  function expense(
    category: string,
    expenseDate: string,
    amount: number,
  ): Promise<string> {
    return created(`/properties/${rentTest.setup().houseId}/expenses`, {
      amount,
      category,
      expenseDate,
    });
  }

  describe('payments', () => {
    it('separates rent due by due date from receipts by received date', async () => {
      const january = await expected(JANUARY);
      const february = await expected(FEBRUARY);

      await expected(MARCH);
      await receive(PART, '2026-02-20', [
        { amount: PART, expectedRentId: january },
      ]);
      await receive(CREDIT, '2026-02-25');
      await send('POST', `/expected-rents/${february}/reductions`, {
        amount: REDUCTION,
        explanation: 'Obras na cozinha',
      });
      await send(
        'POST',
        `/contracts/${rentTest.setup().contractId}/deposit-movements`,
        { amount: RENT, date: '2026-01-02', kind: 'received' },
      );

      const body = await report<PaymentReport>('payments', '?year=2026');

      expect(body.year).toBe(2026);
      expect(body.months).toHaveLength(12);
      expect(body.months.slice(0, 4)).toEqual([
        { ...figures(RENT, 0, 0), month: '2026-01' },
        { ...figures(RENT, REDUCTION, PART + CREDIT), month: '2026-02' },
        { ...figures(RENT, 0, 0), month: '2026-03' },
        { ...figures(0, 0, 0), month: '2026-04' },
      ]);
      expect(body.totals).toEqual(figures(3 * RENT, REDUCTION, PART + CREDIT));

      // March is due today, so it is not yet overdue.
      expect(body.overdue.map((entry) => entry.dueDate)).toEqual([
        JANUARY.dueDate,
        FEBRUARY.dueDate,
      ]);
      expect(body.overdueTotal).toBe(RENT - PART + RENT - REDUCTION);
      expect(body.overdue[0].property.name).toBe(TEST_HOUSE.name);
      expect(body.gaps).toEqual([]);
    });

    it("shows today's overdue rent in any year and counts nothing of other years", async () => {
      await expected(JANUARY);

      const body = await report<PaymentReport>('payments', '?year=2025');

      expect(body.totals).toEqual(figures(0, 0, 0));
      expect(body.overdue).toHaveLength(1);
      expect(body.gaps).toEqual([]);
    });

    it('warns of the days of a signed contract that no entry covers, up to today', async () => {
      expect(
        (await report<PaymentReport>('payments', '?year=2026')).gaps,
      ).toMatchObject([{ endDate: '2026-03-01', startDate: '2026-01-01' }]);

      await expected(JANUARY);
      await expected(MARCH);

      expect(
        (await report<PaymentReport>('payments', '?year=2026')).gaps,
      ).toMatchObject([{ endDate: '2026-02-28', startDate: '2026-02-01' }]);

      // A deleted entry is the landlord's choice, not a gap.
      await expected(FEBRUARY).then((id) =>
        send('DELETE', `/expected-rents/${id}`),
      );

      expect(
        (await report<PaymentReport>('payments', '?year=2026')).gaps,
      ).toEqual([]);
    });

    it('narrows the report to one property', async () => {
      await expected(JANUARY);

      const other = await created('/properties', {
        ...TEST_HOUSE,
        name: 'Casa Graça',
      });

      const body = await report<PaymentReport>(
        'payments',
        `?year=2026&propertyId=${other}`,
      );

      expect(body.totals).toEqual(figures(0, 0, 0));
      expect(body.overdue).toEqual([]);
      expect(body.gaps).toEqual([]);
    });
  });

  describe('expenses', () => {
    it('totals the year by month and category, each expense once', async () => {
      const repair = await expense('maintenance', '2026-01-15', 12_000);

      await expense('utilities', '2026-01-20', 3000);
      await expense('utilities', '2026-03-02', 4000);
      await expense('taxes', '2025-12-31', 50_000);

      // An expense that is the actual cost of a piece of work still counts once.
      const work = await created(
        `/properties/${rentTest.setup().houseId}/maintenance`,
        { estimatedAmount: 99_000, reportedDate: '2026-01-10', title: 'Canos' },
      );

      await send('PUT', `/maintenance/${work}/expenses/${repair}`);

      const body = await report<ExpenseReport>('expenses', '?year=2026');

      expect(body.total).toBe(19_000);
      expect(body.months.slice(0, 3)).toEqual([
        { month: '2026-01', total: 15_000 },
        { month: '2026-02', total: 0 },
        { month: '2026-03', total: 4000 },
      ]);
      expect(body.categories).toContainEqual({
        category: 'utilities',
        total: 7000,
      });
      expect(body.categories).toContainEqual({ category: 'taxes', total: 0 });

      const utilities = await report<ExpenseReport>(
        'expenses',
        '?year=2026&category=utilities',
      );

      expect(utilities.total).toBe(7000);
    });
  });

  describe('portfolio', () => {
    it('counts the signed contracts of each property', async () => {
      await created('/properties', { ...TEST_HOUSE, name: 'Casa Graça' });

      const body = await report<PortfolioReport>('portfolio', '?year=2026');

      expect(body.properties).toEqual([
        {
          activeContracts: 1,
          archived: false,
          contractsEnding: 1,
          contractsStarting: 1,
          id: rentTest.setup().houseId,
          name: TEST_HOUSE.name,
          roomCount: 0,
        },
        expect.objectContaining({ activeContracts: 0, name: 'Casa Graça' }),
      ]);

      const later = await report<PortfolioReport>('portfolio', '?year=2027');

      expect(later.properties[0]).toMatchObject({
        activeContracts: 1,
        contractsEnding: 0,
        contractsStarting: 0,
      });
    });
  });

  describe('access and validation', () => {
    it('needs read access to every area a report reads', async () => {
      const { guest } = rentTest.setup();

      await join(viewerOnly('expenses'));

      expect(await status(get('/reports/expenses?year=2026', guest))).toBe(200);
      expect(await status(get('/reports/payments?year=2026', guest))).toBe(403);
    });

    it('needs both properties and contracts for the portfolio report', async () => {
      const { guest } = rentTest.setup();

      await join(viewerOnly('properties'));

      expect(await status(get('/reports/portfolio?year=2026', guest))).toBe(
        403,
      );
    });

    it('hides property names from a member who cannot read properties', async () => {
      const { guest } = rentTest.setup();

      await expected(JANUARY);
      await join(viewerOnly('payments'));

      const body = await report<PaymentReport>('payments', '?year=2026', guest);

      expect(body.overdue[0].property.name).toBeNull();
      expect(body.gaps[0].property.name).toBeNull();
    });

    it('refuses a missing or unknown year and other parameters', async () => {
      for (const query of [
        '',
        '?year=1999',
        '?year=2101',
        '?year=26',
        '?year=2026&year=2027',
        '?year=2026&month=1',
        '?year=2026&propertyId=a%20b',
      ]) {
        expect(await status(get(`/reports/payments${query}`))).toBe(400);
      }

      expect(
        await status(get('/reports/expenses?year=2026&category=food')),
      ).toBe(400);
      expect(
        await status(get('/reports/portfolio?year=2026&category=taxes')),
      ).toBe(400);
    });
  });
});
