import { beforeEach, describe, expect, it } from 'vitest';
import { MONTHS_PER_YEAR, SecondsPerEnum } from '@rent-hub/contracts';

import { createSqlContractRepository } from './infrastructure/sql/sql-contract-repository.ts';
import type { SqlDatabase } from './infrastructure/sql/sql-database.ts';
import { createUser, signIn } from './testing/account-helpers.ts';
import type { TestUser } from './testing/account-helpers.ts';
import { createHarness, createMemoryDatabase } from './testing/auth-harness.ts';
import type { Harness } from './testing/auth-harness.ts';

const RECOVERY = 30 * SecondsPerEnum.DAY;
// The harness clock starts on 2026-03-01.
const TODAY = '2026-03-01';
const YEAR_2026 = { endDate: '2026-12-31', startDate: '2026-01-01' };
const YEAR_2027 = { endDate: '2027-12-31', startDate: '2027-01-01' };

const HOUSE = {
  address: 'Rua das Flores',
  locality: 'Lisboa',
  name: 'Casa Alfama',
  postalCode: '1100-123',
};

type Data = Record<string, unknown> & { id: string };

interface Json {
  data: Data;
  error: {
    code: string;
    details?: { conflicts?: unknown[]; fields: unknown[] };
  };
}

describe('contracts', () => {
  let database: SqlDatabase;
  let harness: Harness;
  let owner: TestUser;
  let guest: TestUser;
  let outsider: TestUser;
  let houseId: string;
  let anaId: string;

  function path(suffix: string, account: TestUser = owner): string {
    return `/accounts/${account.accountId}${suffix}`;
  }

  function send(
    method: string,
    suffix: string,
    body?: unknown,
    user: TestUser = owner,
    account: TestUser = owner,
  ): Promise<Response> {
    return harness.send(method, path(suffix, account), body, {
      cookie: user.cookie,
    });
  }

  function get(suffix: string, user: TestUser = owner): Promise<Response> {
    return harness.get(path(suffix), user.cookie);
  }

  async function data(response: Response | Promise<Response>): Promise<Data> {
    const json: Json = await (await response).json();

    return json.data;
  }

  async function created(
    suffix: string,
    body: unknown,
    user: TestUser = owner,
    account: TestUser = owner,
  ): Promise<Data> {
    const response = await send('POST', suffix, body, user, account);

    expect(response.status).toBe(201);

    return data(response);
  }

  async function code(response: Response | Promise<Response>): Promise<string> {
    const json: Json = await (await response).json();

    return json.error.code;
  }

  async function fields(response: Response): Promise<unknown[] | undefined> {
    const json: Json = await response.json();

    expect(response.status).toBe(422);

    return json.error.details?.fields;
  }

  function draft(overrides: Record<string, unknown> = {}): Promise<Data> {
    return created('/contracts', {
      ...YEAR_2026,
      propertyId: houseId,
      tenantIds: [anaId],
      ...overrides,
    });
  }

  function act(
    contractId: string,
    action: string,
    body?: unknown,
    method = 'POST',
  ): Promise<Response> {
    return send(method, `/contracts/${contractId}/${action}`, body);
  }

  async function signed(
    overrides: Record<string, unknown> = {},
  ): Promise<Data> {
    const contract = await draft(overrides);

    const response = await act(contract.id, 'sign');

    expect(response.status).toBe(200);

    return data(response);
  }

  async function room(name: string, propertyId = houseId): Promise<string> {
    const made = await created(`/properties/${propertyId}/rooms`, { name });

    return made.id;
  }

  async function fetched(contractId: string): Promise<Data> {
    return data(get(`/contracts/${contractId}`));
  }

  async function join(access: Record<string, string>): Promise<void> {
    await harness.post(
      path('/invitations'),
      { access, email: guest.email },
      { cookie: owner.cookie },
    );

    const accepted = await harness.post(
      '/invitations/accept',
      { token: harness.lastToken() },
      { clientAddress: guest.clientAddress, cookie: guest.cookie },
    );

    expect(accepted.status).toBe(200);
  }

  // Sessions end while the clock moves, so the owner signs in again afterwards.
  async function later(seconds: number): Promise<void> {
    harness.advance(seconds);

    owner.cookie = await signIn(harness, owner);
  }

  function rows(sql: string): Promise<Record<string, unknown>[]> {
    return database.query({ sql, values: [] });
  }

  beforeEach(async () => {
    database = createMemoryDatabase();
    harness = createHarness(database);
    owner = await createUser(harness, 'owner@example.test', '198.51.100.1');
    guest = await createUser(harness, 'guest@example.test', '198.51.100.2');
    outsider = await createUser(harness, 'other@example.test', '198.51.100.3');
    houseId = (await created('/properties', HOUSE)).id;
    anaId = (await created('/tenants', { name: 'Ana Silva' })).id;
  });

  describe('drafts', () => {
    it('creates a draft with the required fields and unknown household details', async () => {
      const contract = await draft();

      const now = harness.now().toISOString();

      expect(contract).toEqual({
        cancelledAt: null,
        children: null,
        createdAt: now,
        currency: 'EUR',
        currentEndDate: '2026-12-31',
        depositAmount: null,
        earlyEndDate: null,
        effectiveEndDate: '2026-12-31',
        endDate: '2026-12-31',
        id: contract.id,
        noticeDeadline: null,
        otherAdults: null,
        periods: [],
        pets: 'unknown',
        property: { id: houseId, name: 'Casa Alfama' },
        renewal: { nonRenewal: null, proposed: null, state: 'none' },
        renewalMonths: null,
        rentAmount: null,
        rentFrequency: null,
        room: null,
        signedAt: null,
        signers: [{ id: anaId, name: 'Ana Silva' }],
        startDate: '2026-01-01',
        status: 'draft',
        updatedAt: now,
      });
      expect(await fetched(contract.id)).toEqual(contract);
    });

    it('stores a room, several signers, the household, and the agreed amounts', async () => {
      const blueId = await room('Quarto azul');

      const ruiId = (await created('/tenants', { name: 'Rui Costa' })).id;

      const contract = await draft({
        children: 2,
        depositAmount: 150_000,
        noticeDeadline: '2026-09-01',
        otherAdults: 0,
        pets: 'yes',
        renewalMonths: MONTHS_PER_YEAR,
        rentAmount: 75_000,
        rentFrequency: 'monthly',
        roomId: blueId,
        tenantIds: [ruiId, anaId],
      });

      expect(contract).toMatchObject({
        children: 2,
        depositAmount: 150_000,
        noticeDeadline: '2026-09-01',
        otherAdults: 0,
        pets: 'yes',
        renewalMonths: MONTHS_PER_YEAR,
        rentAmount: 75_000,
        rentFrequency: 'monthly',
        room: { id: blueId, name: 'Quarto azul' },
        signers: [
          { id: anaId, name: 'Ana Silva' },
          { id: ruiId, name: 'Rui Costa' },
        ],
      });
      // A draft does not have a renewal waiting yet.
      expect(contract.renewal).toEqual({
        nonRenewal: null,
        proposed: null,
        state: 'none',
      });
    });

    it('shows each signer with the property', async () => {
      await draft();

      const tenants: { data: { id: string }[] } = await (
        await get(`/properties/${houseId}/tenants`)
      ).json();

      expect(tenants.data.map((tenant) => tenant.id)).toEqual([anaId]);
    });

    it('rejects missing, invalid, and unknown fields together', async () => {
      const response = await send('POST', '/contracts', {
        children: -1,
        depositAmount: 10.5,
        endDate: '2026-02-30',
        household: 'two students',
        otherAdults: 100,
        pets: 'maybe',
        renewalMonths: 0,
        rentAmount: 0,
        rentFrequency: 'daily',
        roomId: 'not valid!',
        tenantIds: [],
      });

      expect(await fields(response)).toEqual([
        { code: 'UNKNOWN_FIELD', field: 'household' },
        { code: 'INVALID', field: 'children' },
        { code: 'INVALID', field: 'depositAmount' },
        { code: 'INVALID', field: 'endDate' },
        { code: 'INVALID', field: 'otherAdults' },
        { code: 'INVALID', field: 'pets' },
        { code: 'REQUIRED', field: 'propertyId' },
        { code: 'INVALID', field: 'renewalMonths' },
        { code: 'INVALID', field: 'rentAmount' },
        { code: 'INVALID', field: 'rentFrequency' },
        { code: 'INVALID', field: 'roomId' },
        { code: 'REQUIRED', field: 'startDate' },
        { code: 'INVALID', field: 'tenantIds' },
      ]);
      expect(await rows('SELECT id FROM contracts')).toEqual([]);
    });

    it('rejects an end before the start, a rent without its frequency, and repeated signers', async () => {
      const base = { ...YEAR_2026, propertyId: houseId, tenantIds: [anaId] };

      expect(
        await fields(
          await send('POST', '/contracts', { ...base, endDate: '2025-12-31' }),
        ),
      ).toEqual([{ code: 'INVALID', field: 'endDate' }]);
      expect(
        await fields(
          await send('POST', '/contracts', { ...base, rentAmount: 50_000 }),
        ),
      ).toEqual([{ code: 'INVALID', field: 'rentFrequency' }]);
      expect(
        await fields(
          await send('POST', '/contracts', {
            ...base,
            tenantIds: [anaId, anaId],
          }),
        ),
      ).toEqual([{ code: 'INVALID', field: 'tenantIds' }]);
    });

    it('accepts a contract of a single day', async () => {
      const contract = await draft({
        endDate: '2026-05-01',
        startDate: '2026-05-01',
      });

      expect(contract.endDate).toBe('2026-05-01');
    });

    it('rejects a property, room, or signer that does not belong to the account', async () => {
      const other = await created('/properties', HOUSE, outsider, outsider);

      const otherTenant = await created(
        '/tenants',
        { name: 'Eva Dias' },
        outsider,
        outsider,
      );

      const secondHouse = await created('/properties', {
        ...HOUSE,
        name: 'Casa Graça',
      });

      const foreignRoom = await room('Sótão', secondHouse.id);

      const base = { ...YEAR_2026, propertyId: houseId, tenantIds: [anaId] };

      expect(
        await fields(
          await send('POST', '/contracts', { ...base, propertyId: other.id }),
        ),
      ).toEqual([{ code: 'INVALID', field: 'propertyId' }]);
      expect(
        await fields(
          await send('POST', '/contracts', { ...base, roomId: foreignRoom }),
        ),
      ).toEqual([{ code: 'INVALID', field: 'roomId' }]);
      expect(
        await fields(
          await send('POST', '/contracts', {
            ...base,
            tenantIds: [otherTenant.id],
          }),
        ),
      ).toEqual([{ code: 'INVALID', field: 'tenantIds' }]);
      expect(await rows('SELECT id FROM contracts')).toEqual([]);
    });

    it('refuses an archived property, room, or signer', async () => {
      const blueId = await room('Quarto azul');

      const ruiId = (await created('/tenants', { name: 'Rui Costa' })).id;

      await send('POST', `/properties/${houseId}/rooms/${blueId}/archive`, {});
      await send('POST', `/tenants/${ruiId}/archive`, {});

      const base = { ...YEAR_2026, propertyId: houseId, tenantIds: [anaId] };

      expect(
        await code(send('POST', '/contracts', { ...base, roomId: blueId })),
      ).toBe('ARCHIVED');
      expect(
        await code(send('POST', '/contracts', { ...base, tenantIds: [ruiId] })),
      ).toBe('ARCHIVED');

      await send('POST', `/properties/${houseId}/archive`, {});

      expect(await code(send('POST', '/contracts', base))).toBe('ARCHIVED');
    });

    it('changes a draft and replaces its signers', async () => {
      const contract = await draft();

      const ruiId = (await created('/tenants', { name: 'Rui Costa' })).id;

      await later(SecondsPerEnum.DAY);

      const changed = await data(
        send('PATCH', `/contracts/${contract.id}`, {
          endDate: '2027-06-30',
          pets: 'no',
          tenantIds: [ruiId],
        }),
      );

      expect(changed).toMatchObject({
        currentEndDate: '2027-06-30',
        endDate: '2027-06-30',
        pets: 'no',
        signers: [{ id: ruiId, name: 'Rui Costa' }],
        startDate: '2026-01-01',
        updatedAt: harness.now().toISOString(),
      });
      expect(await fetched(contract.id)).toEqual(changed);
    });

    it('drops the room when a draft moves to another property', async () => {
      const blueId = await room('Quarto azul');

      const secondHouse = await created('/properties', {
        ...HOUSE,
        name: 'Casa Graça',
      });

      const contract = await draft({ roomId: blueId });

      const moved = await data(
        send('PATCH', `/contracts/${contract.id}`, {
          propertyId: secondHouse.id,
        }),
      );

      expect(moved.property).toEqual({
        id: secondHouse.id,
        name: 'Casa Graça',
      });
      expect(moved.room).toBeNull();
    });

    it('rejects a change that leaves the dates in the wrong order', async () => {
      const contract = await draft();

      expect(
        await fields(
          await send('PATCH', `/contracts/${contract.id}`, {
            startDate: '2027-01-01',
          }),
        ),
      ).toEqual([{ code: 'INVALID', field: 'endDate' }]);
      expect(
        await fields(await send('PATCH', `/contracts/${contract.id}`, {})),
      ).toEqual([{ code: 'REQUIRED', field: 'body' }]);
    });
  });

  describe('listing', () => {
    it('filters by property and by status', async () => {
      const secondHouse = await created('/properties', {
        ...HOUSE,
        name: 'Casa Graça',
      });

      const first = await signed();

      const second = await draft({ ...YEAR_2027 });

      const third = await draft({ propertyId: secondHouse.id });

      async function ids(query: string): Promise<string[]> {
        const json: { data: { id: string }[] } = await (
          await get(`/contracts${query}`)
        ).json();

        return json.data.map((entry) => entry.id).sort();
      }

      expect(await ids('')).toEqual([first.id, second.id, third.id].sort());
      expect(await ids(`?propertyId=${houseId}`)).toEqual(
        [first.id, second.id].sort(),
      );
      expect(await ids('?status=signed')).toEqual([first.id]);
      expect(await ids(`?status=draft&propertyId=${secondHouse.id}`)).toEqual([
        third.id,
      ]);
      expect(await ids('?status=ended')).toEqual([]);
    });

    it('rejects an unknown filter or status', async () => {
      expect((await get('/contracts?status=open')).status).toBe(400);
      expect((await get('/contracts?tenant=1')).status).toBe(400);
      expect((await get('/contracts?propertyId=a&propertyId=b')).status).toBe(
        400,
      );
    });
  });

  describe('permissions', () => {
    it('lets a viewer read and refuses every change', async () => {
      const contract = await draft();

      await join({ contracts: 'viewer' });

      expect((await get(`/contracts/${contract.id}`, guest)).status).toBe(200);
      expect((await get('/contracts', guest)).status).toBe(200);
      expect(
        await code(
          send(
            'POST',
            '/contracts',
            { ...YEAR_2026, propertyId: houseId, tenantIds: [anaId] },
            guest,
          ),
        ),
      ).toBe('FORBIDDEN');

      for (const [method, suffix, body] of [
        ['PATCH', '', { pets: 'no' }],
        ['DELETE', '', undefined],
        ['POST', '/sign', {}],
        ['POST', '/cancel', {}],
        ['POST', '/return-to-draft', {}],
        ['PUT', '/early-end', { date: '2026-06-30' }],
        ['DELETE', '/early-end', undefined],
        ['POST', '/renewals', {}],
        ['DELETE', '/renewals/latest', undefined],
        [
          'PUT',
          '/non-renewal',
          { intendedEndDate: '2026-12-31', noticeSentDate: '2026-09-01' },
        ],
        ['DELETE', '/non-renewal', undefined],
      ] as const) {
        const response = await send(
          method,
          `/contracts/${contract.id}${suffix}`,
          body,
          guest,
        );

        expect(response.status, `${method} ${suffix}`).toBe(403);
      }
    });

    it('refuses a member without access to contracts and a user outside the account', async () => {
      const contract = await draft();

      await join({ contracts: 'no_access' });

      expect((await get(`/contracts/${contract.id}`, guest)).status).toBe(403);
      expect((await get('/contracts', guest)).status).toBe(403);
      expect((await get(`/contracts/${contract.id}`, outsider)).status).toBe(
        404,
      );
    });

    it('hides property and signer names from a member who may not read those areas', async () => {
      const blueId = await room('Quarto azul');

      const contract = await draft({ roomId: blueId });

      await join({
        contracts: 'editor',
        properties: 'no_access',
        tenants: 'no_access',
      });

      const seen = await data(get(`/contracts/${contract.id}`, guest));

      expect(seen.property).toEqual({ id: houseId, name: null });
      expect(seen.room).toEqual({ id: blueId, name: null });
      expect(seen.signers).toEqual([{ id: anaId, name: null }]);
    });

    it('needs read access to properties and tenants to choose them', async () => {
      const contract = await draft();

      await join({
        contracts: 'editor',
        properties: 'no_access',
        tenants: 'no_access',
      });

      expect(
        await code(
          send(
            'POST',
            '/contracts',
            { ...YEAR_2026, propertyId: houseId, tenantIds: [anaId] },
            guest,
          ),
        ),
      ).toBe('FORBIDDEN');
      expect(
        await code(
          send(
            'PATCH',
            `/contracts/${contract.id}`,
            { tenantIds: [anaId] },
            guest,
          ),
        ),
      ).toBe('FORBIDDEN');
      expect(
        await code(
          send(
            'PATCH',
            `/contracts/${contract.id}`,
            { propertyId: houseId },
            guest,
          ),
        ),
      ).toBe('FORBIDDEN');
      expect(
        (
          await send(
            'PATCH',
            `/contracts/${contract.id}`,
            { pets: 'no' },
            guest,
          )
        ).status,
      ).toBe(200);
      expect(
        (await send('POST', `/contracts/${contract.id}/sign`, {}, guest))
          .status,
      ).toBe(200);
    });

    it('does not reach a contract through another account', async () => {
      const contract = await draft();

      expect(
        (
          await send(
            'GET',
            `/contracts/${contract.id}`,
            undefined,
            outsider,
            outsider,
          )
        ).status,
      ).toBe(404);
      expect(
        (
          await send(
            'POST',
            `/contracts/${contract.id}/sign`,
            {},
            outsider,
            outsider,
          )
        ).status,
      ).toBe(404);
    });
  });

  describe('signing and conflicts', () => {
    it('marks a draft as signed and records when', async () => {
      const contract = await signed();

      expect(contract.status).toBe('signed');
      expect(contract.signedAt).toBe(harness.now().toISOString());
      expect((await act(contract.id, 'sign')).status).toBe(200);
    });

    it('lets drafts overlap and refuses the second signature with the conflict', async () => {
      const first = await signed();

      const second = await draft({
        endDate: '2027-06-30',
        startDate: '2026-07-01',
      });

      const response = await act(second.id, 'sign');

      const json: Json = await response.json();

      expect(response.status).toBe(409);
      expect(json.error.code).toBe('CONTRACT_CONFLICT');
      expect(json.error.details).toEqual({
        conflicts: [
          {
            contractId: first.id,
            endDate: '2026-12-31',
            pendingRenewal: false,
            roomId: null,
            startDate: '2026-01-01',
          },
        ],
        fields: [],
      });
      expect((await fetched(second.id)).status).toBe('draft');
    });

    it('treats both ends of a period as occupied', async () => {
      await signed();

      const sameLastDay = await draft({
        endDate: '2027-12-31',
        startDate: '2026-12-31',
      });

      const sameFirstDay = await draft({
        endDate: '2026-01-01',
        startDate: '2025-06-01',
      });

      const dayAfter = await draft({ ...YEAR_2027 });

      const dayBefore = await draft({
        endDate: '2025-12-31',
        startDate: '2025-06-01',
      });

      expect(await code(act(sameLastDay.id, 'sign'))).toBe('CONTRACT_CONFLICT');
      expect(await code(act(sameFirstDay.id, 'sign'))).toBe(
        'CONTRACT_CONFLICT',
      );
      expect((await act(dayAfter.id, 'sign')).status).toBe(200);
      expect((await act(dayBefore.id, 'sign')).status).toBe(200);
    });

    it('lets different rooms overlap and refuses the same room', async () => {
      const blueId = await room('Quarto azul');

      const greenId = await room('Quarto verde');

      await signed({ roomId: blueId });

      const otherRoom = await draft({ roomId: greenId });

      const sameRoom = await draft({ roomId: blueId });

      expect((await act(otherRoom.id, 'sign')).status).toBe(200);
      expect(await code(act(sameRoom.id, 'sign'))).toBe('CONTRACT_CONFLICT');
    });

    it('refuses the whole property against any of its rooms, both ways', async () => {
      const blueId = await room('Quarto azul');

      await signed({ roomId: blueId });

      const whole = await draft();

      expect(await code(act(whole.id, 'sign'))).toBe('CONTRACT_CONFLICT');

      const secondHouse = await created('/properties', {
        ...HOUSE,
        name: 'Casa Graça',
      });

      const atticId = await room('Sótão', secondHouse.id);

      await signed({ propertyId: secondHouse.id });

      const attic = await draft({
        propertyId: secondHouse.id,
        roomId: atticId,
      });

      expect(await code(act(attic.id, 'sign'))).toBe('CONTRACT_CONFLICT');
    });

    it('does not compare contracts of different properties', async () => {
      const secondHouse = await created('/properties', {
        ...HOUSE,
        name: 'Casa Graça',
      });

      await signed();

      const elsewhere = await signed({ propertyId: secondHouse.id });

      expect(elsewhere.status).toBe('signed');
    });

    it('lets only one of two overlapping signatures through', async () => {
      const first = await draft();

      const second = await draft();

      const responses = await Promise.all([
        act(first.id, 'sign'),
        act(second.id, 'sign'),
      ]);

      expect(responses.map((response) => response.status).sort()).toEqual([
        200, 409,
      ]);
      expect(
        await rows("SELECT id FROM contracts WHERE status = 'signed'"),
      ).toHaveLength(1);
    });

    it('refuses to sign after the property or a signer was archived', async () => {
      const contract = await draft();

      await send('POST', `/tenants/${anaId}/archive`, {});

      expect(await code(act(contract.id, 'sign'))).toBe('ARCHIVED');

      await send('POST', `/tenants/${anaId}/unarchive`, {});
      await send('POST', `/properties/${houseId}/archive`, {});

      expect(await code(act(contract.id, 'sign'))).toBe('ARCHIVED');
      expect((await fetched(contract.id)).status).toBe('draft');
    });

    it('applies a change only to the version it was based on', async () => {
      const repository = createSqlContractRepository(database);

      const contract = await draft();

      const stale = await repository.find(owner.accountId, contract.id);

      if (!stale) throw new Error('Expected the contract');

      await send('PATCH', `/contracts/${contract.id}`, { pets: 'no' });

      const saved = await repository.save({
        activity: {
          accountId: owner.accountId,
          action: 'updated',
          actorUserId: owner.userId,
          area: 'contracts',
          associatedArea: null,
          id: 'stale-activity',
          occurredAt: harness.now().toISOString(),
          resourceId: contract.id,
          resourceType: 'contract',
        },
        addPeriod: null,
        checkConflict: false,
        expectedVersion: stale.version,
        record: { ...stale, pets: 'yes', version: stale.version + 1 },
        removePeriod: null,
        replaceSigners: false,
        requireActiveParties: false,
        requireNoPayments: false,
      });

      expect(saved).toBe(false);
      expect((await fetched(contract.id)).pets).toBe('no');
      expect(
        await rows("SELECT id FROM activity_logs WHERE id = 'stale-activity'"),
      ).toEqual([]);
    });
  });

  describe('corrections, cancellation, and endings', () => {
    it('locks the signed terms and leaves the household and renewal terms open', async () => {
      const contract = await signed();

      for (const change of [
        { endDate: '2027-01-31' },
        { startDate: '2026-02-01' },
        { tenantIds: [anaId] },
        { propertyId: houseId },
        { roomId: null },
        { rentAmount: 80_000, rentFrequency: 'monthly' },
        { depositAmount: 100_000 },
      ]) {
        expect(
          await code(send('PATCH', `/contracts/${contract.id}`, change)),
        ).toBe('CONTRACT_SIGNED');
      }

      const changed = await data(
        send('PATCH', `/contracts/${contract.id}`, {
          children: 1,
          noticeDeadline: '2026-09-30',
          otherAdults: 1,
          pets: 'no',
          renewalMonths: 6,
        }),
      );

      expect(changed).toMatchObject({
        children: 1,
        endDate: '2026-12-31',
        noticeDeadline: '2026-09-30',
        otherAdults: 1,
        pets: 'no',
        renewalMonths: 6,
        status: 'signed',
      });
    });

    it('returns a signed contract to draft, which frees its dates', async () => {
      const first = await signed();

      const second = await draft();

      expect(await code(act(second.id, 'sign'))).toBe('CONTRACT_CONFLICT');

      const returned = await data(act(first.id, 'return-to-draft'));

      expect(returned).toMatchObject({ signedAt: null, status: 'draft' });
      expect((await act(second.id, 'sign')).status).toBe(200);
      expect(await code(act(first.id, 'sign'))).toBe('CONTRACT_CONFLICT');
      expect(
        (
          await send('PATCH', `/contracts/${first.id}`, {
            ...YEAR_2027,
          })
        ).status,
      ).toBe(200);
      expect((await act(first.id, 'sign')).status).toBe(200);
    });

    it('cancels a draft and a signed contract that has not started', async () => {
      const first = await draft();

      const future = await signed({ ...YEAR_2027 });

      const cancelledDraft = await data(act(first.id, 'cancel'));

      const cancelledFuture = await data(act(future.id, 'cancel'));

      expect(cancelledDraft).toMatchObject({
        cancelledAt: harness.now().toISOString(),
        status: 'cancelled',
      });
      expect(cancelledFuture.status).toBe('cancelled');
      expect((await act(first.id, 'cancel')).status).toBe(200);
      expect(await code(act(first.id, 'sign'))).toBe('CONTRACT_STATE');
      expect(
        await code(send('PATCH', `/contracts/${first.id}`, { pets: 'no' })),
      ).toBe('CONTRACT_STATE');
      expect(await code(act(first.id, 'return-to-draft'))).toBe(
        'CONTRACT_STATE',
      );
      // The cancelled contract no longer holds 2027.
      expect((await signed({ ...YEAR_2027 })).status).toBe('signed');
    });

    it('refuses to cancel a contract from its first day on', async () => {
      const startsToday = await signed({
        endDate: TODAY,
        startDate: TODAY,
      });

      const startsTomorrow = await signed({
        endDate: '2027-12-31',
        startDate: '2026-03-02',
      });

      expect(await code(act(startsToday.id, 'cancel'))).toBe(
        'CONTRACT_STARTED',
      );
      expect((await act(startsTomorrow.id, 'cancel')).status).toBe(200);
    });

    it('shows a contract as ended from the day after its end date', async () => {
      const contract = await signed({
        endDate: '2026-03-02',
        startDate: '2026-01-01',
      });

      await later(SecondsPerEnum.DAY);

      expect((await fetched(contract.id)).status).toBe('signed');

      await later(SecondsPerEnum.DAY);

      expect((await fetched(contract.id)).status).toBe('ended');

      const ended: { data: { id: string }[] } = await (
        await get('/contracts?status=ended')
      ).json();

      expect(ended.data.map((entry) => entry.id)).toEqual([contract.id]);
    });

    it('records an early end, keeps the signed dates, and frees the days after it', async () => {
      const contract = await signed();

      const next = await draft({
        endDate: '2026-12-31',
        startDate: '2026-07-01',
      });

      const onLastDay = await draft({
        endDate: '2026-12-31',
        startDate: '2026-06-30',
      });

      const ended = await data(
        act(contract.id, 'early-end', { date: '2026-06-30' }, 'PUT'),
      );

      expect(ended).toMatchObject({
        currentEndDate: '2026-12-31',
        earlyEndDate: '2026-06-30',
        effectiveEndDate: '2026-06-30',
        endDate: '2026-12-31',
        status: 'signed',
      });
      expect(await code(act(onLastDay.id, 'sign'))).toBe('CONTRACT_CONFLICT');
      expect((await act(next.id, 'sign')).status).toBe(200);

      await later(200 * SecondsPerEnum.DAY);

      expect((await fetched(contract.id)).status).toBe('ended_early');
    });

    it('accepts an early end only inside the contract and before its scheduled end', async () => {
      const contract = await signed();

      const unsigned = await draft({ ...YEAR_2027 });

      for (const date of ['2025-12-31', '2026-12-31', '2027-01-15']) {
        expect(
          await fields(await act(contract.id, 'early-end', { date }, 'PUT')),
        ).toEqual([{ code: 'INVALID', field: 'date' }]);
      }

      expect(
        await fields(await act(contract.id, 'early-end', {}, 'PUT')),
      ).toEqual([{ code: 'REQUIRED', field: 'date' }]);
      expect(
        (await act(contract.id, 'early-end', { date: '2026-01-01' }, 'PUT'))
          .status,
      ).toBe(200);
      expect(
        await code(
          act(unsigned.id, 'early-end', { date: '2027-06-30' }, 'PUT'),
        ),
      ).toBe('CONTRACT_STATE');
    });

    it('refuses to remove or move an early end onto days taken meanwhile', async () => {
      const contract = await signed();

      await act(contract.id, 'early-end', { date: '2026-06-30' }, 'PUT');
      await signed({ endDate: '2026-12-31', startDate: '2026-09-01' });

      expect(
        await code(act(contract.id, 'early-end', undefined, 'DELETE')),
      ).toBe('CONTRACT_CONFLICT');
      expect(
        await code(
          act(contract.id, 'early-end', { date: '2026-09-01' }, 'PUT'),
        ),
      ).toBe('CONTRACT_CONFLICT');
      expect(
        (await act(contract.id, 'early-end', { date: '2026-08-31' }, 'PUT'))
          .status,
      ).toBe(200);
      expect((await fetched(contract.id)).earlyEndDate).toBe('2026-08-31');
    });

    it('removes an early end when the days are still free', async () => {
      const contract = await signed();

      await act(contract.id, 'early-end', { date: '2026-06-30' }, 'PUT');

      const restored = await data(
        act(contract.id, 'early-end', undefined, 'DELETE'),
      );

      expect(restored).toMatchObject({
        earlyEndDate: null,
        effectiveEndDate: '2026-12-31',
      });
    });

    it('refuses a return to draft while the contract has recorded events', async () => {
      const contract = await signed({ renewalMonths: MONTHS_PER_YEAR });

      await act(contract.id, 'early-end', { date: '2026-06-30' }, 'PUT');

      expect(await code(act(contract.id, 'return-to-draft'))).toBe(
        'CONTRACT_HAS_EVENTS',
      );

      await act(contract.id, 'early-end', undefined, 'DELETE');
      await act(contract.id, 'renewals', {});

      expect(await code(act(contract.id, 'return-to-draft'))).toBe(
        'CONTRACT_HAS_EVENTS',
      );

      await act(contract.id, 'renewals/latest', undefined, 'DELETE');

      expect((await act(contract.id, 'return-to-draft')).status).toBe(200);
    });
  });

  describe('renewals', () => {
    it('proposes the next period and keeps it from other contracts until resolved', async () => {
      const contract = await signed({
        noticeDeadline: '2026-09-01',
        renewalMonths: MONTHS_PER_YEAR,
      });

      const next = await draft({ ...YEAR_2027 });

      expect(contract.renewal).toEqual({
        nonRenewal: null,
        proposed: { endDate: '2027-12-31', startDate: '2027-01-01' },
        state: 'upcoming',
      });

      const response = await act(next.id, 'sign');

      const json: Json = await response.json();

      expect(response.status).toBe(409);
      expect(json.error.details?.conflicts).toEqual([
        {
          contractId: contract.id,
          endDate: '2027-12-31',
          pendingRenewal: true,
          roomId: null,
          startDate: '2026-01-01',
        },
      ]);
      expect(
        (await signed({ endDate: '2028-12-31', startDate: '2028-01-01' }))
          .status,
      ).toBe('signed');
    });

    it('confirms a renewal in the same contract and proposes the following one', async () => {
      const contract = await signed({
        noticeDeadline: '2026-09-01',
        renewalMonths: MONTHS_PER_YEAR,
      });

      const response = await act(contract.id, 'renewals', {});

      const renewed = await data(response);

      expect(response.status).toBe(201);
      expect(renewed).toMatchObject({
        currentEndDate: '2027-12-31',
        effectiveEndDate: '2027-12-31',
        endDate: '2026-12-31',
        noticeDeadline: null,
        periods: [
          {
            confirmedAt: harness.now().toISOString(),
            endDate: '2027-12-31',
            sequence: 1,
            startDate: '2027-01-01',
          },
        ],
        renewal: {
          nonRenewal: null,
          proposed: { endDate: '2028-12-31', startDate: '2028-01-01' },
          state: 'upcoming',
        },
        renewalMonths: MONTHS_PER_YEAR,
      });
      expect(await fetched(contract.id)).toEqual(renewed);
    });

    it('takes the terms of the following renewal with the confirmation', async () => {
      const contract = await signed({ renewalMonths: MONTHS_PER_YEAR });

      const renewed = await data(
        act(contract.id, 'renewals', {
          noticeDeadline: '2027-09-01',
          renewalMonths: 6,
        }),
      );

      expect(renewed).toMatchObject({
        noticeDeadline: '2027-09-01',
        renewal: {
          proposed: { endDate: '2028-06-30', startDate: '2028-01-01' },
        },
        renewalMonths: 6,
      });

      const last = await data(
        act(contract.id, 'renewals', { renewalMonths: null }),
      );

      expect(last).toMatchObject({
        currentEndDate: '2028-06-30',
        renewal: { proposed: null, state: 'none' },
        renewalMonths: null,
      });
      expect(await code(act(contract.id, 'renewals', {}))).toBe(
        'NO_PENDING_RENEWAL',
      );
    });

    it('checks the following period against signed contracts before confirming', async () => {
      const contract = await signed({ renewalMonths: MONTHS_PER_YEAR });

      await signed({ endDate: '2028-12-31', startDate: '2028-01-01' });

      expect(await code(act(contract.id, 'renewals', {}))).toBe(
        'CONTRACT_CONFLICT',
      );
      expect((await fetched(contract.id)).periods).toEqual([]);

      const renewed = await data(
        act(contract.id, 'renewals', { renewalMonths: null }),
      );

      expect(renewed.currentEndDate).toBe('2027-12-31');
    });

    it('undoes the last confirmed renewal', async () => {
      const contract = await signed({ renewalMonths: MONTHS_PER_YEAR });

      await act(contract.id, 'renewals', {});

      const undone = await data(
        act(contract.id, 'renewals/latest', undefined, 'DELETE'),
      );

      expect(undone).toMatchObject({
        currentEndDate: '2026-12-31',
        periods: [],
        renewal: {
          proposed: { endDate: '2027-12-31', startDate: '2027-01-01' },
        },
      });
      expect(
        await code(act(contract.id, 'renewals/latest', undefined, 'DELETE')),
      ).toBe('NO_PENDING_RENEWAL');
      expect(await rows('SELECT sequence FROM contract_periods')).toEqual([]);
    });

    it('records a non-renewal, which frees the proposed period', async () => {
      const contract = await signed({ renewalMonths: MONTHS_PER_YEAR });

      const next = await draft({ ...YEAR_2027 });

      const declined = await data(
        act(
          contract.id,
          'non-renewal',
          { intendedEndDate: '2026-12-31', noticeSentDate: '2026-08-15' },
          'PUT',
        ),
      );

      expect(declined.renewal).toEqual({
        nonRenewal: {
          intendedEndDate: '2026-12-31',
          noticeSentDate: '2026-08-15',
        },
        proposed: null,
        state: 'non_renewal_recorded',
      });
      expect(await code(act(contract.id, 'renewals', {}))).toBe(
        'NO_PENDING_RENEWAL',
      );
      expect((await act(next.id, 'sign')).status).toBe(200);
      // The proposed period is now taken, so the non-renewal cannot be withdrawn.
      expect(
        await code(act(contract.id, 'non-renewal', undefined, 'DELETE')),
      ).toBe('CONTRACT_CONFLICT');
    });

    it('corrects and withdraws a non-renewal', async () => {
      const contract = await signed({ renewalMonths: MONTHS_PER_YEAR });

      const body = {
        intendedEndDate: '2026-12-31',
        noticeSentDate: '2026-08-15',
      };

      await act(contract.id, 'non-renewal', body, 'PUT');

      const corrected = await data(
        act(
          contract.id,
          'non-renewal',
          { ...body, noticeSentDate: '2026-08-20' },
          'PUT',
        ),
      );

      const withdrawn = await data(
        act(contract.id, 'non-renewal', undefined, 'DELETE'),
      );

      expect(corrected.renewal).toMatchObject({
        nonRenewal: { noticeSentDate: '2026-08-20' },
      });
      expect(withdrawn.renewal).toMatchObject({
        nonRenewal: null,
        state: 'upcoming',
      });
    });

    it('validates a non-renewal and needs a renewal to decline', async () => {
      const renewing = await signed({ renewalMonths: MONTHS_PER_YEAR });

      expect(
        await fields(
          await act(
            renewing.id,
            'non-renewal',
            { intendedEndDate: '2027-01-01', noticeSentDate: '2026-08-15' },
            'PUT',
          ),
        ),
      ).toEqual([{ code: 'INVALID', field: 'intendedEndDate' }]);
      expect(
        await fields(
          await act(
            renewing.id,
            'non-renewal',
            { noticeSentDate: 'soon' },
            'PUT',
          ),
        ),
      ).toEqual([
        { code: 'REQUIRED', field: 'intendedEndDate' },
        { code: 'INVALID', field: 'noticeSentDate' },
      ]);

      const plain = await draft({
        endDate: '2029-12-31',
        startDate: '2029-01-01',
      });

      await act(plain.id, 'sign');

      expect(
        await code(
          act(
            plain.id,
            'non-renewal',
            { intendedEndDate: '2029-12-31', noticeSentDate: '2029-08-15' },
            'PUT',
          ),
        ),
      ).toBe('NO_PENDING_RENEWAL');
    });

    it('checks conflicts when renewal terms are added to a signed contract', async () => {
      const contract = await signed();

      await signed({ ...YEAR_2027 });

      expect(
        await code(
          send('PATCH', `/contracts/${contract.id}`, {
            renewalMonths: MONTHS_PER_YEAR,
          }),
        ),
      ).toBe('CONTRACT_CONFLICT');
      expect((await fetched(contract.id)).renewalMonths).toBeNull();
    });

    it('stops proposing a renewal once the contract ends early', async () => {
      const contract = await signed({ renewalMonths: MONTHS_PER_YEAR });

      const ended = await data(
        act(contract.id, 'early-end', { date: '2026-06-30' }, 'PUT'),
      );

      expect(ended.renewal).toMatchObject({ proposed: null, state: 'none' });
      expect(
        (await signed({ endDate: '2027-12-31', startDate: '2026-07-01' }))
          .status,
      ).toBe('signed');
    });
  });

  describe('deletion', () => {
    it('deletes a draft for 30 days and restores it', async () => {
      const contract = await draft();

      expect((await send('DELETE', `/contracts/${contract.id}`)).status).toBe(
        204,
      );
      expect((await get(`/contracts/${contract.id}`)).status).toBe(404);

      const deleted: { data: Record<string, unknown>[] } = await (
        await get('/deleted-items')
      ).json();

      expect(deleted.data).toMatchObject([
        {
          area: 'contracts',
          label: 'Casa Alfama (2026-01-01 – 2026-12-31)',
          parent: { resourceId: houseId, resourceType: 'property' },
          resourceId: contract.id,
          resourceType: 'contract',
        },
      ]);

      const restored = await send(
        'POST',
        `/deleted-items/contract/${contract.id}/restore`,
        {},
      );

      expect(restored.status).toBe(204);
      expect((await fetched(contract.id)).status).toBe('draft');
    });

    it('keeps signed contracts and deletes cancelled ones', async () => {
      const contract = await signed({ ...YEAR_2027 });

      expect(await code(send('DELETE', `/contracts/${contract.id}`))).toBe(
        'CONTRACT_RETAINED',
      );

      await act(contract.id, 'cancel');

      expect((await send('DELETE', `/contracts/${contract.id}`)).status).toBe(
        204,
      );
    });

    it('purges a deleted contract with its signers after the recovery period', async () => {
      const contract = await draft();

      await send('DELETE', `/contracts/${contract.id}`);

      harness.advance(RECOVERY);

      const summary = await harness.purgeExpired();

      expect(summary.purged).toBe(1);
      expect(await rows('SELECT id FROM contracts')).toEqual([]);
      expect(await rows('SELECT tenant_id FROM contract_tenants')).toEqual([]);
    });
  });

  describe('what contracts stop in the portfolio', () => {
    it('stops archiving and deleting a property with a signed contract that has not ended', async () => {
      const future = await signed({ ...YEAR_2027 });

      expect(
        await code(send('POST', `/properties/${houseId}/archive`, {})),
      ).toBe('ACTIVE_COMMITMENTS');
      expect(await code(send('DELETE', `/properties/${houseId}`))).toBe(
        'ACTIVE_COMMITMENTS',
      );

      await act(future.id, 'cancel');

      expect(await code(send('DELETE', `/properties/${houseId}`))).toBe(
        'RETAINED_HISTORY',
      );
      expect(
        (await send('POST', `/properties/${houseId}/archive`, {})).status,
      ).toBe(200);
    });

    it('lets a property with only ended contracts be archived, not deleted', async () => {
      await signed({ endDate: '2026-03-01', startDate: '2026-01-01' });

      expect(
        await code(send('POST', `/properties/${houseId}/archive`, {})),
      ).toBe('ACTIVE_COMMITMENTS');

      await later(SecondsPerEnum.DAY);

      expect(await code(send('DELETE', `/properties/${houseId}`))).toBe(
        'RETAINED_HISTORY',
      );
      expect(
        (await send('POST', `/properties/${houseId}/archive`, {})).status,
      ).toBe(200);
    });

    it('keeps blocking while a renewal is unresolved, even after the proposed period', async () => {
      const contract = await signed({
        endDate: '2026-03-01',
        renewalMonths: 1,
        startDate: '2026-01-01',
      });

      await later(90 * SecondsPerEnum.DAY);

      expect(
        await code(send('POST', `/properties/${houseId}/archive`, {})),
      ).toBe('ACTIVE_COMMITMENTS');

      await act(
        contract.id,
        'non-renewal',
        { intendedEndDate: '2026-03-01', noticeSentDate: '2026-02-01' },
        'PUT',
      );

      expect(
        (await send('POST', `/properties/${houseId}/archive`, {})).status,
      ).toBe(200);
    });

    it('lets a property be deleted once its contracts are deleted, and purges them together', async () => {
      const contract = await draft();

      expect(await code(send('DELETE', `/properties/${houseId}`))).toBe(
        'RETAINED_HISTORY',
      );

      await send('DELETE', `/contracts/${contract.id}`);

      expect((await send('DELETE', `/properties/${houseId}`)).status).toBe(204);
      expect(
        await code(
          send('POST', `/deleted-items/contract/${contract.id}/restore`, {}),
        ),
      ).toBe('PARENT_DELETED');

      harness.advance(RECOVERY);

      await harness.purgeExpired();
      await harness.purgeExpired();

      expect(await rows('SELECT id FROM contracts')).toEqual([]);
      expect(await rows('SELECT id FROM properties')).toEqual([]);
    });

    it('applies the same rules to a room, including a contract for the whole property', async () => {
      const blueId = await room('Quarto azul');

      const greenId = await room('Quarto verde');

      const roomPath = `/properties/${houseId}/rooms`;

      const contract = await signed({ roomId: blueId });

      expect(
        await code(send('POST', `${roomPath}/${blueId}/archive`, {})),
      ).toBe('ACTIVE_COMMITMENTS');
      expect(await code(send('DELETE', `${roomPath}/${blueId}`))).toBe(
        'ACTIVE_COMMITMENTS',
      );
      expect(
        (await send('POST', `${roomPath}/${greenId}/archive`, {})).status,
      ).toBe(200);

      await act(contract.id, 'return-to-draft');

      expect(await code(send('DELETE', `${roomPath}/${blueId}`))).toBe(
        'RETAINED_HISTORY',
      );

      await send('DELETE', `/contracts/${contract.id}`);

      // A deleted contract can still be restored, so its room stays.
      expect(await code(send('DELETE', `${roomPath}/${blueId}`))).toBe(
        'RETAINED_HISTORY',
      );

      await signed();

      expect(
        await code(send('POST', `${roomPath}/${blueId}/archive`, {})),
      ).toBe('ACTIVE_COMMITMENTS');
    });

    it('keeps a signer while a contract names them, and allows archiving', async () => {
      const contract = await draft();

      expect(await code(send('DELETE', `/tenants/${anaId}`))).toBe(
        'RETAINED_HISTORY',
      );
      expect(
        await code(send('DELETE', `/properties/${houseId}/tenants/${anaId}`)),
      ).toBe('RETAINED_HISTORY');
      expect((await send('POST', `/tenants/${anaId}/archive`, {})).status).toBe(
        200,
      );

      await send('POST', `/tenants/${anaId}/unarchive`, {});
      await send('DELETE', `/contracts/${contract.id}`);

      expect(
        (await send('DELETE', `/properties/${houseId}/tenants/${anaId}`))
          .status,
      ).toBe(204);
      expect(await code(send('DELETE', `/tenants/${anaId}`))).toBe(
        'RETAINED_HISTORY',
      );
    });
  });

  describe('activity', () => {
    it('records each step of a contract', async () => {
      const contract = await signed({ renewalMonths: MONTHS_PER_YEAR });

      await act(contract.id, 'renewals', {});
      await act(contract.id, 'renewals/latest', undefined, 'DELETE');
      await act(
        contract.id,
        'non-renewal',
        { intendedEndDate: '2026-12-31', noticeSentDate: '2026-08-15' },
        'PUT',
      );
      await act(contract.id, 'non-renewal', undefined, 'DELETE');
      await act(contract.id, 'early-end', { date: '2026-06-30' }, 'PUT');
      await act(contract.id, 'early-end', undefined, 'DELETE');
      await send('PATCH', `/contracts/${contract.id}`, { pets: 'no' });
      await act(contract.id, 'return-to-draft');
      await act(contract.id, 'cancel');
      await send('DELETE', `/contracts/${contract.id}`);

      const logged = await rows(
        "SELECT action, area FROM activity_logs WHERE resource_type = 'contract' ORDER BY rowid",
      );

      expect(logged.map((entry) => entry.action)).toEqual([
        'created',
        'signed',
        'renewal_confirmed',
        'renewal_undone',
        'non_renewal_recorded',
        'non_renewal_removed',
        'ended_early',
        'early_end_removed',
        'updated',
        'returned_to_draft',
        'cancelled',
        'deleted',
      ]);
      expect(new Set(logged.map((entry) => entry.area))).toEqual(
        new Set(['contracts']),
      );
    });

    it('records nothing for a refused signature', async () => {
      await signed();

      const second = await draft();

      await act(second.id, 'sign');

      expect(
        await rows("SELECT id FROM activity_logs WHERE action = 'signed'"),
      ).toHaveLength(1);
    });
  });
});
