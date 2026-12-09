import { beforeEach, describe, expect, it } from 'vitest';
import { SecondsPerEnum } from '@rent-hub/contracts';

import type { PortfolioGuards } from './application/portfolio/ports.ts';
import { NO_BLOCKS } from './domain/portfolio.ts';
import type { Blocks } from './domain/portfolio.ts';
import type { SqlDatabase } from './infrastructure/sql/sql-database.ts';
import { createUser, signIn } from './testing/account-helpers.ts';
import type { TestUser } from './testing/account-helpers.ts';
import { createHarness, createMemoryDatabase } from './testing/auth-harness.ts';
import type { Harness } from './testing/auth-harness.ts';

const RECOVERY = 30 * SecondsPerEnum.DAY;
const VALID_NIF = '123456789';

const HOUSE = {
  address: 'Rua das Flores',
  locality: 'Lisboa',
  name: 'Casa Alfama',
  postalCode: '1100-123',
};

interface Json {
  data: Record<string, unknown> & { id: string };
  error: { code: string; details?: { fields: unknown[] } };
}

describe('properties, rooms, and tenants', () => {
  let database: SqlDatabase;
  let harness: Harness;
  let owner: TestUser;
  let guest: TestUser;
  let outsider: TestUser;
  let blocks: Blocks;

  const guards: PortfolioGuards = {
    linkBlocks: () => Promise.resolve(NO_BLOCKS),
    propertyBlocks: () => Promise.resolve(blocks),
    roomBlocks: () => Promise.resolve(blocks),
    tenantBlocks: () => Promise.resolve(blocks),
  };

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

  async function created(
    suffix: string,
    body: unknown,
    user: TestUser = owner,
  ): Promise<Json['data']> {
    const response = await send('POST', suffix, body, user);

    expect(response.status).toBe(201);

    const json: Json = await response.json();

    return json.data;
  }

  async function names(
    suffix: string,
    user: TestUser = owner,
  ): Promise<string[]> {
    const response = await get(suffix, user);

    expect(response.status).toBe(200);

    const json: { data: { name: string }[] } = await response.json();

    return json.data.map((entry) => entry.name);
  }

  async function code(response: Response | Promise<Response>): Promise<string> {
    const json: Json = await (await response).json();

    return json.error.code;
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

  function rows(sql: string): Promise<Record<string, unknown>[]> {
    return database.query({ sql, values: [] });
  }

  beforeEach(async () => {
    database = createMemoryDatabase();
    blocks = NO_BLOCKS;
    harness = createHarness(database, undefined, { portfolioGuards: guards });
    owner = await createUser(harness, 'owner@example.test', '198.51.100.1');
    guest = await createUser(harness, 'guest@example.test', '198.51.100.2');
    outsider = await createUser(harness, 'other@example.test', '198.51.100.3');
  });

  describe('properties', () => {
    it('creates a property with the required fields and trims text', async () => {
      const property = await created('/properties', {
        ...HOUSE,
        name: '  Casa Alfama  ',
      });

      expect(property).toEqual({
        address: 'Rua das Flores',
        archivedAt: null,
        areaSquareMeters: null,
        bedrooms: null,
        buildingNumber: null,
        createdAt: harness.now().toISOString(),
        floorDoor: null,
        id: property.id,
        locality: 'Lisboa',
        name: 'Casa Alfama',
        notes: null,
        postalCode: '1100-123',
        roomCount: 0,
        rooms: [],
        type: null,
        updatedAt: harness.now().toISOString(),
      });
      expect(await names('/properties')).toEqual(['Casa Alfama']);
    });

    it('stores the optional details', async () => {
      const property = await created('/properties', {
        ...HOUSE,
        areaSquareMeters: 82.5,
        bedrooms: 3,
        buildingNumber: '12',
        floorDoor: '2.º Esq.',
        notes: 'Renovado em 2020',
        type: 'apartment',
      });

      const fetched: Json = await (
        await get(`/properties/${property.id}`)
      ).json();

      expect(fetched.data).toMatchObject({
        areaSquareMeters: 82.5,
        bedrooms: 3,
        buildingNumber: '12',
        floorDoor: '2.º Esq.',
        notes: 'Renovado em 2020',
        type: 'apartment',
      });
    });

    it('rejects missing, invalid, and unknown fields together', async () => {
      const response = await send('POST', '/properties', {
        address: ' ',
        areaSquareMeters: 0,
        bedrooms: 1.5,
        colour: 'blue',
        locality: 'Lisboa',
        postalCode: '1100123',
        type: 'castle',
      });

      const json: Json = await response.json();

      expect(response.status).toBe(422);
      expect(json.error.details?.fields).toEqual([
        { code: 'UNKNOWN_FIELD', field: 'colour' },
        { code: 'REQUIRED', field: 'address' },
        { code: 'INVALID', field: 'areaSquareMeters' },
        { code: 'INVALID', field: 'bedrooms' },
        { code: 'REQUIRED', field: 'name' },
        { code: 'INVALID', field: 'postalCode' },
        { code: 'INVALID', field: 'type' },
      ]);
      expect(await rows('SELECT id FROM properties')).toEqual([]);
    });

    it('changes only the fields that are sent and clears an optional one with null', async () => {
      const property = await created('/properties', { ...HOUSE, bedrooms: 2 });

      harness.advance(60);

      const response = await send('PATCH', `/properties/${property.id}`, {
        bedrooms: null,
        locality: 'Porto',
      });

      const json: Json = await response.json();

      expect(response.status).toBe(200);
      expect(json.data).toMatchObject({
        bedrooms: null,
        createdAt: property.createdAt,
        locality: 'Porto',
        name: 'Casa Alfama',
        updatedAt: harness.now().toISOString(),
      });
    });

    it('does not accept an empty change or a blank required field', async () => {
      const property = await created('/properties', HOUSE);

      const empty = await send('PATCH', `/properties/${property.id}`, {});

      const blank = await send('PATCH', `/properties/${property.id}`, {
        name: '',
      });

      expect(empty.status).toBe(422);
      expect(blank.status).toBe(422);
      expect(await names('/properties')).toEqual(['Casa Alfama']);
    });

    it('lets a Viewer read and only an Editor change', async () => {
      const property = await created('/properties', HOUSE);

      await join({ properties: 'viewer' });

      expect(await names('/properties', guest)).toEqual(['Casa Alfama']);
      expect((await get(`/properties/${property.id}`, guest)).status).toBe(200);
      expect((await send('POST', '/properties', HOUSE, guest)).status).toBe(
        403,
      );
      expect(
        (await send('PATCH', `/properties/${property.id}`, HOUSE, guest))
          .status,
      ).toBe(403);
      expect(
        (await send('DELETE', `/properties/${property.id}`, undefined, guest))
          .status,
      ).toBe(403);
    });

    it('hides properties from a member without access and from other accounts', async () => {
      const property = await created('/properties', HOUSE);

      await join({ properties: 'no_access', tenants: 'editor' });

      expect((await get('/properties', guest)).status).toBe(403);
      expect((await get(`/properties/${property.id}`, guest)).status).toBe(403);
      expect((await get('/properties', outsider)).status).toBe(404);
      expect(
        (
          await harness.get(
            `/accounts/${outsider.accountId}/properties/${property.id}`,
            outsider.cookie,
          )
        ).status,
      ).toBe(404);
    });

    it('requires the application origin for changes', async () => {
      const response = await harness.post(path('/properties'), HOUSE, {
        cookie: owner.cookie,
        origin: 'https://elsewhere.example',
      });

      expect(response.status).toBe(403);
      expect(await code(response)).toBe('ORIGIN_NOT_ALLOWED');
    });
  });

  describe('rooms', () => {
    let propertyId: string;

    beforeEach(async () => {
      propertyId = (await created('/properties', HOUSE)).id;
    });

    function room(suffix = ''): string {
      return `/properties/${propertyId}/rooms${suffix}`;
    }

    it('adds named rooms that use the property and counts them', async () => {
      const blue = await created(room(), { name: ' Quarto azul ' });

      await created(room(), { name: 'Quarto do fundo' });

      const fetched: Json = await (
        await get(`/properties/${propertyId}`)
      ).json();

      expect(blue).toMatchObject({ name: 'Quarto azul', propertyId });
      expect(fetched.data.roomCount).toBe(2);
      expect(fetched.data.rooms).toMatchObject([
        { name: 'Quarto azul' },
        { name: 'Quarto do fundo' },
      ]);
    });

    it('rejects a second room with the same name in the same property', async () => {
      const blue = await created(room(), { name: 'Quarto azul' });

      const other = await created(room(), { name: 'Outro' });

      const duplicate = await send('POST', room(), { name: 'quarto AZUL' });

      const renamed = await send('PATCH', room(`/${other.id}`), {
        name: 'Quarto azul',
      });

      const same = await send('PATCH', room(`/${blue.id}`), {
        name: 'Quarto Azul',
      });

      expect(duplicate.status).toBe(409);
      expect(await code(duplicate)).toBe('ROOM_NAME_TAKEN');
      expect(renamed.status).toBe(409);
      expect(same.status).toBe(200);
      expect((await send('POST', room(), {})).status).toBe(422);
    });

    it('archives and restores a room and keeps an archived room read-only', async () => {
      const blue = await created(room(), { name: 'Quarto azul' });

      const archived: Json = await (
        await send('POST', room(`/${blue.id}/archive`))
      ).json();

      const rename = await send('PATCH', room(`/${blue.id}`), { name: 'Novo' });

      const remove = await send('DELETE', room(`/${blue.id}`));

      const fetched: Json = await (
        await get(`/properties/${propertyId}`)
      ).json();

      expect(archived.data.archivedAt).toBe(harness.now().toISOString());
      expect(await code(rename)).toBe('ARCHIVED');
      expect(await code(remove)).toBe('ARCHIVED');
      expect(fetched.data.roomCount).toBe(0);
      expect(fetched.data.rooms).toHaveLength(1);

      const restored: Json = await (
        await send('POST', room(`/${blue.id}/unarchive`))
      ).json();

      expect(restored.data.archivedAt).toBeNull();
    });

    it('deletes a room for 30 days and restores it under its property', async () => {
      const blue = await created(room(), { name: 'Quarto azul' });

      expect((await send('DELETE', room(`/${blue.id}`))).status).toBe(204);

      const deleted: { data: Record<string, unknown>[] } = await (
        await get('/deleted-items')
      ).json();

      expect(deleted.data).toMatchObject([
        {
          area: 'properties',
          label: 'Quarto azul',
          parent: { resourceId: propertyId, resourceType: 'property' },
          resourceId: blue.id,
          resourceType: 'room',
        },
      ]);
      expect(
        ((await (await get(`/properties/${propertyId}`)).json()) as Json).data
          .rooms,
      ).toEqual([]);

      const restored = await send(
        'POST',
        `/deleted-items/room/${blue.id}/restore`,
      );

      expect(restored.status).toBe(204);
      expect(
        ((await (await get(`/properties/${propertyId}`)).json()) as Json).data
          .rooms,
      ).toHaveLength(1);
    });

    it('does not reach a room through another property or account', async () => {
      const blue = await created(room(), { name: 'Quarto azul' });

      const other = await created('/properties', { ...HOUSE, name: 'Outra' });

      const wrongProperty = await send(
        'PATCH',
        `/properties/${other.id}/rooms/${blue.id}`,
        { name: 'Novo' },
      );

      const wrongAccount = await send(
        'PATCH',
        room(`/${blue.id}`),
        { name: 'Novo' },
        outsider,
        outsider,
      );

      expect(wrongProperty.status).toBe(404);
      expect(wrongAccount.status).toBe(404);
    });
  });

  describe('archiving and deleting a property', () => {
    let propertyId: string;

    beforeEach(async () => {
      propertyId = (await created('/properties', HOUSE)).id;
    });

    it('moves an archived property to the archived list and makes it read-only', async () => {
      const response = await send('POST', `/properties/${propertyId}/archive`);

      expect(response.status).toBe(200);
      expect(await names('/properties')).toEqual([]);
      expect(await names('/properties?archived=true')).toEqual(['Casa Alfama']);
      expect((await get(`/properties/${propertyId}`)).status).toBe(200);

      for (const attempt of [
        send('PATCH', `/properties/${propertyId}`, { name: 'Nova' }),
        send('POST', `/properties/${propertyId}/rooms`, { name: 'Quarto' }),
        send('POST', `/properties/${propertyId}/tenants`, { name: 'Ana' }),
        send('DELETE', `/properties/${propertyId}`),
      ]) {
        expect(await code(attempt)).toBe('ARCHIVED');
      }

      await send('POST', `/properties/${propertyId}/unarchive`);

      expect(await names('/properties')).toEqual(['Casa Alfama']);
      expect(
        (await send('PATCH', `/properties/${propertyId}`, { name: 'Nova' }))
          .status,
      ).toBe(200);
    });

    it('treats a repeated archive or restore as already done', async () => {
      await send('POST', `/properties/${propertyId}/archive`);

      const again = await send('POST', `/properties/${propertyId}/archive`);

      const restored = await send(
        'POST',
        `/properties/${propertyId}/unarchive`,
      );

      const restoredAgain = await send(
        'POST',
        `/properties/${propertyId}/unarchive`,
      );

      expect(again.status).toBe(200);
      expect(restored.status).toBe(200);
      expect(restoredAgain.status).toBe(200);
      expect(
        await rows("SELECT id FROM activity_logs WHERE action = 'archived'"),
      ).toHaveLength(1);
    });

    it('blocks archiving and deleting while a commitment exists', async () => {
      blocks = { ...NO_BLOCKS, commitments: true };

      const archive = await send('POST', `/properties/${propertyId}/archive`);

      const remove = await send('DELETE', `/properties/${propertyId}`);

      expect(archive.status).toBe(409);
      expect(await code(archive)).toBe('ACTIVE_COMMITMENTS');
      expect(await code(remove)).toBe('ACTIVE_COMMITMENTS');
      expect(await names('/properties')).toEqual(['Casa Alfama']);
    });

    it('allows archiving but not deleting while history is retained', async () => {
      blocks = { ...NO_BLOCKS, history: true };

      const remove = await send('DELETE', `/properties/${propertyId}`);

      const archive = await send('POST', `/properties/${propertyId}/archive`);

      expect(await code(remove)).toBe('RETAINED_HISTORY');
      expect(archive.status).toBe(200);
    });

    it('blocks deleting while documents are attached', async () => {
      blocks = { ...NO_BLOCKS, documents: true };

      const remove = await send('DELETE', `/properties/${propertyId}`);

      expect(await code(remove)).toBe('DOCUMENTS_ATTACHED');
      expect(
        (await send('POST', `/properties/${propertyId}/archive`)).status,
      ).toBe(200);
    });

    it('deletes a property with its rooms and tenants and restores them together', async () => {
      await created(`/properties/${propertyId}/rooms`, { name: 'Quarto azul' });
      await created(`/properties/${propertyId}/tenants`, { name: 'Ana Silva' });

      expect((await send('DELETE', `/properties/${propertyId}`)).status).toBe(
        204,
      );
      expect((await get(`/properties/${propertyId}`)).status).toBe(404);
      expect(
        (await send('POST', `/properties/${propertyId}/rooms`, { name: 'X' }))
          .status,
      ).toBe(404);
      expect(await names('/properties')).toEqual([]);
      expect(await names('/tenants')).toEqual(['Ana Silva']);

      const restored = await send(
        'POST',
        `/deleted-items/property/${propertyId}/restore`,
      );

      expect(restored.status).toBe(204);
      expect(await names(`/properties/${propertyId}/tenants`)).toEqual([
        'Ana Silva',
      ]);
      expect(
        ((await (await get(`/properties/${propertyId}`)).json()) as Json).data
          .rooms,
      ).toHaveLength(1);
    });

    it('purges a deleted property with its rooms and tenant links after 30 days', async () => {
      await created(`/properties/${propertyId}/rooms`, { name: 'Quarto azul' });
      await created(`/properties/${propertyId}/tenants`, { name: 'Ana Silva' });
      await send('DELETE', `/properties/${propertyId}`);

      harness.advance(RECOVERY + 1);

      const summary = await harness.purgeExpired();

      owner = { ...owner, cookie: await signIn(harness, owner) };

      expect(summary).toMatchObject({ failed: 0, purged: 1 });
      expect(await rows('SELECT id FROM properties')).toEqual([]);
      expect(await rows('SELECT id FROM rentable_rooms')).toEqual([]);
      expect(await rows('SELECT tenant_id FROM property_tenants')).toEqual([]);
      expect(await names('/tenants')).toEqual(['Ana Silva']);
    });
  });

  describe('tenants', () => {
    let propertyId: string;

    beforeEach(async () => {
      propertyId = (await created('/properties', HOUSE)).id;
    });

    it('requires only a name and validates the optional contact details', async () => {
      const ana = await created('/tenants', { name: 'Ana Silva' });

      const full = await created('/tenants', {
        email: 'rui@example.test',
        name: 'Rui Costa',
        nif: VALID_NIF,
        phone: '+351 912 345 678',
      });

      const invalid = await send('POST', '/tenants', {
        birthDate: '1990-01-01',
        email: 'not-an-email',
        nif: '123456780',
        phone: 'abc',
      });

      const json: Json = await invalid.json();

      expect(ana).toMatchObject({ email: null, nif: null, phone: null });
      expect(full).toMatchObject({ nif: VALID_NIF, phone: '+351 912 345 678' });
      expect(invalid.status).toBe(422);
      expect(json.error.details?.fields).toEqual([
        { code: 'UNKNOWN_FIELD', field: 'birthDate' },
        { code: 'INVALID', field: 'email' },
        { code: 'REQUIRED', field: 'name' },
        { code: 'INVALID', field: 'nif' },
        { code: 'INVALID', field: 'phone' },
      ]);
    });

    it('adds a new tenant from the property page and reuses one in another property', async () => {
      const other = await created('/properties', { ...HOUSE, name: 'Outra' });

      const ana = await created(`/properties/${propertyId}/tenants`, {
        name: 'Ana Silva',
      });

      const reused = await send('POST', `/properties/${other.id}/tenants`, {
        tenantId: ana.id,
      });

      const again = await send('POST', `/properties/${other.id}/tenants`, {
        tenantId: ana.id,
      });

      expect(reused.status).toBe(201);
      expect(again.status).toBe(201);
      expect(await names(`/properties/${propertyId}/tenants`)).toEqual([
        'Ana Silva',
      ]);
      expect(await names(`/properties/${other.id}/tenants`)).toEqual([
        'Ana Silva',
      ]);
      expect(await names('/tenants')).toEqual(['Ana Silva']);
      expect(await rows('SELECT tenant_id FROM property_tenants')).toHaveLength(
        2,
      );
    });

    it('never links a tenant of another account', async () => {
      const foreign: Json = await (
        await send('POST', '/tenants', { name: 'Externo' }, outsider, outsider)
      ).json();

      const response = await send('POST', `/properties/${propertyId}/tenants`, {
        tenantId: foreign.data.id,
      });

      const mixed = await send('POST', `/properties/${propertyId}/tenants`, {
        name: 'Ana',
        tenantId: foreign.data.id,
      });

      expect(response.status).toBe(404);
      expect(mixed.status).toBe(422);
      expect(await names(`/properties/${propertyId}/tenants`)).toEqual([]);
    });

    it('lets a member who may view the property and edit tenants add one', async () => {
      await join({ properties: 'viewer', tenants: 'editor' });

      const added = await send(
        'POST',
        `/properties/${propertyId}/tenants`,
        { name: 'Ana Silva' },
        guest,
      );

      expect(added.status).toBe(201);
      expect(await names(`/properties/${propertyId}/tenants`, guest)).toEqual([
        'Ana Silva',
      ]);
    });

    it('does not show or change tenants without the tenants area', async () => {
      await created(`/properties/${propertyId}/tenants`, { name: 'Ana Silva' });
      await join({ properties: 'editor', tenants: 'no_access' });

      expect(
        (await get(`/properties/${propertyId}/tenants`, guest)).status,
      ).toBe(403);
      expect((await get('/tenants', guest)).status).toBe(403);
      expect(
        (
          await send(
            'POST',
            `/properties/${propertyId}/tenants`,
            { name: 'Rui' },
            guest,
          )
        ).status,
      ).toBe(403);

      const property: Json = await (
        await get(`/properties/${propertyId}`, guest)
      ).json();

      expect(JSON.stringify(property)).not.toContain('Ana');
    });

    it('lets a tenants Viewer read but not add or remove', async () => {
      const ana = await created(`/properties/${propertyId}/tenants`, {
        name: 'Ana Silva',
      });

      await join({ properties: 'editor', tenants: 'viewer' });

      expect(await names(`/properties/${propertyId}/tenants`, guest)).toEqual([
        'Ana Silva',
      ]);
      expect(
        (
          await send(
            'DELETE',
            `/properties/${propertyId}/tenants/${ana.id}`,
            undefined,
            guest,
          )
        ).status,
      ).toBe(403);
      expect(
        (await send('PATCH', `/tenants/${ana.id}`, { name: 'X' }, guest))
          .status,
      ).toBe(403);
    });

    it('removes a tenant from a property without deleting the tenant', async () => {
      const ana = await created(`/properties/${propertyId}/tenants`, {
        name: 'Ana Silva',
      });

      const removed = await send(
        'DELETE',
        `/properties/${propertyId}/tenants/${ana.id}`,
      );

      const again = await send(
        'DELETE',
        `/properties/${propertyId}/tenants/${ana.id}`,
      );

      expect(removed.status).toBe(204);
      expect(again.status).toBe(404);
      expect(await names(`/properties/${propertyId}/tenants`)).toEqual([]);
      expect(await names('/tenants')).toEqual(['Ana Silva']);
    });

    it('changes, archives, and restores a tenant', async () => {
      const ana = await created('/tenants', {
        name: 'Ana Silva',
        nif: VALID_NIF,
      });

      const changed: Json = await (
        await send('PATCH', `/tenants/${ana.id}`, {
          email: 'ana@example.test',
          nif: null,
        })
      ).json();

      expect(changed.data).toMatchObject({
        email: 'ana@example.test',
        name: 'Ana Silva',
        nif: null,
      });

      await send('POST', `/tenants/${ana.id}/archive`);

      expect(await names('/tenants')).toEqual([]);
      expect(await names('/tenants?archived=true')).toEqual(['Ana Silva']);
      expect(
        await code(send('PATCH', `/tenants/${ana.id}`, { name: 'Outra' })),
      ).toBe('ARCHIVED');
      expect(
        await code(
          send('POST', `/properties/${propertyId}/tenants`, {
            tenantId: ana.id,
          }),
        ),
      ).toBe('ARCHIVED');

      await send('POST', `/tenants/${ana.id}/unarchive`);

      expect(await names('/tenants')).toEqual(['Ana Silva']);
    });

    it('keeps a tenant that a retained contract references and allows archiving instead', async () => {
      const ana = await created('/tenants', { name: 'Ana Silva' });

      blocks = { ...NO_BLOCKS, history: true };

      const remove = await send('DELETE', `/tenants/${ana.id}`);

      expect(remove.status).toBe(409);
      expect(await code(remove)).toBe('RETAINED_HISTORY');
      expect((await send('POST', `/tenants/${ana.id}/archive`)).status).toBe(
        200,
      );
    });

    it('deletes a tenant for 30 days, hides it from its properties, and restores it', async () => {
      const ana = await created(`/properties/${propertyId}/tenants`, {
        name: 'Ana Silva',
      });

      expect((await send('DELETE', `/tenants/${ana.id}`)).status).toBe(204);
      expect(await names(`/properties/${propertyId}/tenants`)).toEqual([]);
      expect((await get(`/tenants/${ana.id}`)).status).toBe(404);

      await send('POST', `/deleted-items/tenant/${ana.id}/restore`);

      expect(await names(`/properties/${propertyId}/tenants`)).toEqual([
        'Ana Silva',
      ]);

      await send('DELETE', `/tenants/${ana.id}`);

      harness.advance(RECOVERY + 1);

      expect(await harness.purgeExpired()).toMatchObject({ purged: 1 });
      expect(await rows('SELECT id FROM tenants')).toEqual([]);
      expect(await rows('SELECT tenant_id FROM property_tenants')).toEqual([]);
    });

    it('rejects an unknown list filter', async () => {
      expect((await get('/tenants?archived=yes')).status).toBe(400);
      expect((await get('/properties?status=archived')).status).toBe(400);
    });
  });

  it('records who created, changed, archived, and deleted a record without its content', async () => {
    const property = await created('/properties', HOUSE);

    await send('PATCH', `/properties/${property.id}`, { name: 'Nova' });
    await created(`/properties/${property.id}/tenants`, { name: 'Ana Silva' });
    await send('POST', `/properties/${property.id}/archive`);
    await send('POST', `/properties/${property.id}/unarchive`);
    await send('DELETE', `/properties/${property.id}`);

    const entries = await rows(
      'SELECT action, area, resource_type, actor_user_id FROM activity_logs ORDER BY rowid',
    );

    expect(
      entries.map(
        (entry) => `${entry.area}:${entry.resource_type}:${entry.action}`,
      ),
    ).toEqual([
      'properties:property:created',
      'properties:property:updated',
      'tenants:tenant:created',
      'properties:property:tenant_linked',
      'properties:property:archived',
      'properties:property:unarchived',
      'properties:property:deleted',
    ]);
    expect(entries.every((entry) => entry.actor_user_id === owner.userId)).toBe(
      true,
    );
    expect(JSON.stringify(entries)).not.toContain('Ana');
  });
});
