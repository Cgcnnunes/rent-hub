import { describe, expect, it } from 'vitest';

import {
  RENT,
  RENT_PERIODS,
  TEST_HOUSE,
  useRentTest,
  viewerOnly,
} from './testing/index.ts';
import type { TestUser } from './testing/index.ts';

// The harness clock starts on 2026-03-01: the forecast runs to 2026-05-29 and the dates to 2026-03-30.
const { JANUARY } = RENT_PERIODS;

const MONTHLY = { amount: RENT, dueDay: 8, frequency: 'monthly' };
const SHORT_TERM = { endDate: '2026-03-31', renewalMonths: 12 };
const ROOM_HOUSE = {
  ...TEST_HOUSE,
  address: 'Largo do Chafariz 3',
  name: 'Casa do Largo',
};

interface Place {
  contractId: string;
  property: { id: string; name: string | null };
  room: { id: string; name: string | null } | null;
}

interface Dashboard {
  activity: { action: string; resourceType: string }[] | null;
  dates: { date: string; kind: string }[] | null;
  forecast: {
    entries: ({
      amount: number;
      dueDate: string;
      estimated: boolean;
    } & Place)[];
    estimatedTotal: number;
    from: string;
    incomplete: boolean;
    recordedTotal: number;
    to: string;
    total: number;
    unscheduled: Place[];
  } | null;
  maintenance:
    | {
        plannedDate: string | null;
        property: { name: string | null };
        status: string;
        title: string;
      }[]
    | null;
  overdue: { dueDate: string; remainingAmount: number }[] | null;
  overdueTotal: number | null;
  properties:
    | {
        activeContracts: number;
        name: string;
        renewalsPending: number;
        roomCount: number;
        roomsRented: number;
        wholeRented: boolean;
      }[]
    | null;
  today: string;
}

function due(dueDate: string, estimated: boolean) {
  return { amount: RENT, dueDate, estimated };
}

describe('dashboard', () => {
  describe('rent forecast', () => {
    const rentTest = useRentTest({
      ...SHORT_TERM,
      rentAmount: RENT,
      rentFrequency: 'monthly',
    });

    const { data, expectedRent, get, send } = rentTest.api;

    function dashboard(user?: TestUser): Promise<Dashboard> {
      return data(get('/dashboard', user));
    }

    async function scheduleAndRenew(): Promise<void> {
      const { contractId } = rentTest.setup();

      await send('POST', `/contracts/${contractId}/rent/schedule`, MONTHLY);
      await send('POST', `/contracts/${contractId}/renewals`, {});
    }

    it('adds estimates from the schedule to recorded rent, without creating entries', async () => {
      await scheduleAndRenew();

      const { forecast, overdue, overdueTotal, today } = await dashboard();

      expect(today).toBe('2026-03-01');
      expect(forecast).toMatchObject({
        estimatedTotal: 2 * RENT,
        from: '2026-03-01',
        incomplete: false,
        recordedTotal: RENT,
        to: '2026-05-29',
        total: 3 * RENT,
        unscheduled: [],
      });
      expect(forecast?.entries).toMatchObject([
        due('2026-03-08', false),
        due('2026-04-08', true),
        due('2026-05-08', true),
      ]);
      expect(forecast?.entries[0].property.name).toBe('Casa Alfama');
      expect(overdue?.map((entry) => entry.dueDate)).toEqual([
        '2026-01-08',
        '2026-02-08',
      ]);
      expect(overdueTotal).toBe(2 * RENT);

      const ledger = await data<{ expectedRents: unknown[] }>(
        get(`/contracts/${rentTest.setup().contractId}/rent`),
      );

      expect(ledger.expectedRents).toHaveLength(3);
    });

    it('leaves an unconfirmed renewal out', async () => {
      const { contractId } = rentTest.setup();

      await send('POST', `/contracts/${contractId}/rent/schedule`, MONTHLY);

      const { forecast } = await dashboard();

      expect(forecast?.entries).toMatchObject([due('2026-03-08', false)]);
    });

    it('counts only what is still owed on recorded rent', async () => {
      const { contractId } = rentTest.setup();

      const march = await expectedRent(contractId, {
        ...RENT_PERIODS.MARCH,
        dueDate: '2026-03-08',
      });

      await send('POST', `/contracts/${contractId}/rent-receipts`, {
        allocations: [{ amount: RENT, expectedRentId: march }],
        amount: RENT,
        receivedDate: '2026-02-27',
      });

      const { forecast } = await dashboard();

      expect(forecast?.entries).toEqual([]);
      expect(forecast?.unscheduled).toEqual([]);
    });

    it('does not estimate deleted rent and says the forecast may be incomplete', async () => {
      await scheduleAndRenew();

      const ledger = await data<{
        expectedRents: { dueDate: string; id: string }[];
      }>(get(`/contracts/${rentTest.setup().contractId}/rent`));

      const march = ledger.expectedRents.find(
        (entry) => entry.dueDate === '2026-03-08',
      );

      await send('DELETE', `/expected-rents/${march?.id ?? ''}`, {});

      const { forecast } = await dashboard();

      expect(forecast?.incomplete).toBe(true);
      expect(forecast?.entries).toMatchObject([
        due('2026-04-08', true),
        due('2026-05-08', true),
      ]);
    });

    it('names a signed contract with neither a schedule nor recorded rent', async () => {
      const { contractId } = rentTest.setup();

      await expectedRent(contractId, JANUARY);

      const { forecast } = await dashboard();

      expect(forecast?.entries).toEqual([]);
      expect(forecast?.unscheduled).toMatchObject([
        { contractId, property: { name: 'Casa Alfama' }, room: null },
      ]);
    });

    it('shows each section only to a member who can read its areas', async () => {
      const { guest } = rentTest.setup();

      await scheduleAndRenew();
      await rentTest.api.join(viewerOnly('payments'));

      const body = await dashboard(guest);

      expect(body.forecast?.total).toBe(3 * RENT);
      expect(body.forecast?.entries[0].property.name).toBeNull();
      expect(body.overdueTotal).toBe(2 * RENT);
      expect(body.dates).toEqual([]);
      expect(body.properties).toBeNull();
      expect(body.maintenance).toBeNull();
      expect(body.activity).toBeNull();
    });

    it('gives a member without access to any area an empty dashboard', async () => {
      const { guest, outsider } = rentTest.setup();

      await rentTest.api.join(viewerOnly());

      expect(await dashboard(guest)).toMatchObject({
        activity: null,
        dates: null,
        forecast: null,
        maintenance: null,
        overdue: null,
        overdueTotal: null,
        properties: null,
      });
      expect((await get('/dashboard', outsider)).status).toBe(404);
      expect((await get('/dashboard?year=2026')).status).toBe(400);
    });
  });

  describe('properties, maintenance, dates, and activity', () => {
    const rentTest = useRentTest();

    const { contract, created, data, get, join, send } = rentTest.api;

    function dashboard(user?: TestUser): Promise<Dashboard> {
      return data(get('/dashboard', user));
    }

    async function roomHouse(): Promise<string[]> {
      const propertyId = await created('/properties', ROOM_HOUSE);

      const rooms: string[] = [];

      for (const name of ['Quarto 1', 'Quarto 2', 'Quarto 3']) {
        rooms.push(await created(`/properties/${propertyId}/rooms`, { name }));
      }

      return [propertyId, ...rooms];
    }

    it('tells the whole property apart from rented rooms', async () => {
      const [propertyId, first, second] = await roomHouse();

      await contract({
        endDate: '2026-04-30',
        propertyId,
        renewalMonths: 12,
        roomId: first,
      });
      await contract({ propertyId, roomId: second, startDate: '2026-06-01' });
      await contract(
        { propertyId, roomId: second, startDate: '2026-05-01' },
        false,
      );

      const { properties } = await dashboard();

      expect(properties).toEqual([
        expect.objectContaining({
          activeContracts: 1,
          name: 'Casa Alfama',
          renewalsPending: 0,
          roomCount: 0,
          roomsRented: 0,
          wholeRented: true,
        }),
        expect.objectContaining({
          activeContracts: 1,
          name: 'Casa do Largo',
          renewalsPending: 1,
          roomCount: 3,
          roomsRented: 1,
          wholeRented: false,
        }),
      ]);
    });

    it('lists open work with planned work first and the next dates without rent', async () => {
      const { houseId } = rentTest.setup();

      const path = `/properties/${houseId}/maintenance`;

      await created(path, {
        reportedDate: '2026-02-01',
        title: 'Persianas',
      });
      await created(path, {
        plannedDate: '2026-03-12',
        reportedDate: '2026-02-20',
        title: 'Fuga na cozinha',
      });

      const done = await created(path, {
        reportedDate: '2026-01-10',
        title: 'Caldeira',
      });

      await send('PATCH', `/maintenance/${done}`, {
        completedDate: '2026-02-01',
        status: 'completed',
      });

      const { dates, maintenance } = await dashboard();

      expect(maintenance).toMatchObject([
        { plannedDate: '2026-03-12', status: 'open', title: 'Fuga na cozinha' },
        { plannedDate: null, title: 'Persianas' },
      ]);
      expect(dates).toEqual([
        expect.objectContaining({
          date: '2026-03-12',
          kind: 'maintenance_planned',
        }),
      ]);
    });

    it('shows the latest activity, newest first', async () => {
      await created(`/properties/${rentTest.setup().houseId}/maintenance`, {
        reportedDate: '2026-02-01',
        title: 'Persianas',
      });

      const { activity } = await dashboard();

      expect(activity).toHaveLength(5);
      expect(activity?.map((entry) => entry.resourceType)).toContain(
        'maintenance',
      );
    });

    it('hides property names from a member who reads only maintenance', async () => {
      const { guest, houseId } = rentTest.setup();

      await created(`/properties/${houseId}/maintenance`, {
        reportedDate: '2026-02-01',
        title: 'Persianas',
      });
      await join(viewerOnly('maintenance'));

      const body = await dashboard(guest);

      expect(body.maintenance?.[0].property.name).toBeNull();
      expect(body.properties).toBeNull();
      expect(body.forecast).toBeNull();
    });
  });
});
