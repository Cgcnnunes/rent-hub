import { HttpMethodEnum, HttpStatusEnum } from '@rent-hub/contracts';
import { beforeEach, describe, expect, it } from 'vitest';

import type { SqlDatabase } from '../infrastructure/sql/index.ts';

import { createAccountApi } from './account-api.ts';
import type { AccountApi, ResponseData } from './account-api.ts';
import { createTestUsers } from './account-helpers.ts';
import type { TestUser } from './account-helpers.ts';
import { createHarness, createMemoryDatabase } from './auth-harness.ts';
import type { Harness } from './auth-harness.ts';
import { TEST_HOUSE } from './fixtures.ts';

const GARAGE = { ...TEST_HOUSE, name: 'Garagem' };

const PDF_FILE = { content: '%PDF-1.7\nrecibo', name: 'Recibo.pdf' };

const PROPERTY = 'property';

const DOCUMENT = 'document';

// The purge removes the record and the property it belongs to.
const RECORD_AND_PROPERTY = 2;

// What each test of records that belong to a property starts from: three people and two properties.
export interface PropertySetup {
  database: SqlDatabase;
  garageId: string;
  guest: TestUser;
  harness: Harness;
  houseId: string;
  outsider: TestUser;
  owner: TestUser;
}

export interface PropertyTest {
  api: AccountApi;
  setup(): PropertySetup;
}

// Creates a fresh setup before each test, with a scanner that finds every file clean.
export function usePropertyTest(): PropertyTest {
  let started: PropertySetup | undefined;

  const setup = (): PropertySetup => {
    if (!started) throw new Error('The property test has not started');

    return started;
  };

  const api = createAccountApi({
    database: () => setup().database,
    guest: () => setup().guest,
    harness: () => setup().harness,
    owner: () => setup().owner,
  });

  beforeEach(async () => {
    const database = createMemoryDatabase();

    const harness = createHarness(database, undefined, {
      malwareScanner: { scan: () => Promise.resolve('clean') },
    });

    const users = await createTestUsers(harness);

    started = { ...users, database, garageId: '', harness, houseId: '' };
    started.houseId = (await api.created('/properties', TEST_HOUSE)).id;
    started.garageId = (await api.created('/properties', GARAGE)).id;
  });

  return { api, setup };
}

export interface PropertyRecordRules extends PropertyTest {
  // Where the records are listed, such as /expenses.
  collection: string;
  // Records one of them in the house.
  recorded(): Promise<ResponseData>;
  // The name deleted items and documents give them, such as expense.
  resourceType: string;
}

// The rules every record that belongs to a property follows.
export function describePropertyRecordRules(rules: PropertyRecordRules): void {
  const { api, collection, recorded, resourceType, setup } = rules;

  const recordPath = (id: string): string => `${collection}/${id}`;

  const propertyPath = (): string => `/properties/${setup().houseId}`;

  describe(`rules of ${collection} records`, () => {
    it('requires a signed-in user', async () => {
      expect((await setup().harness.get(api.path(collection))).status).toBe(
        HttpStatusEnum.UNAUTHORIZED,
      );
    });

    it('keeps a property with records from being deleted', async () => {
      const record = await recorded();

      const blocked = await api.send(HttpMethodEnum.DELETE, propertyPath());

      expect(blocked.status).toBe(HttpStatusEnum.CONFLICT);
      expect(await api.code(blocked)).toBe('RETAINED_HISTORY');

      // Archiving stays possible: it is what the refusal asks for.
      expect(
        (await api.send(HttpMethodEnum.POST, `${propertyPath()}/archive`))
          .status,
      ).toBe(HttpStatusEnum.OK);

      await api.send(HttpMethodEnum.POST, `${propertyPath()}/unarchive`);
      await api.remove(recordPath(record.id));

      expect(await api.remove(propertyPath())).toBe(HttpStatusEnum.NO_CONTENT);
    });

    it('restores the property before its record and purges the record first', async () => {
      const record = await recorded();

      await api.remove(recordPath(record.id));
      await api.remove(propertyPath());

      const early = await api.restore(resourceType, record.id);

      expect(early.status).toBe(HttpStatusEnum.CONFLICT);
      expect(await api.code(early)).toBe('PARENT_DELETED');

      expect((await api.restore(PROPERTY, setup().houseId)).status).toBe(
        HttpStatusEnum.NO_CONTENT,
      );
      expect((await api.restore(resourceType, record.id)).status).toBe(
        HttpStatusEnum.NO_CONTENT,
      );

      const listed: { data: unknown[] } = await (
        await api.get(collection)
      ).json();

      expect(listed.data).toHaveLength(1);

      await api.remove(recordPath(record.id));
      await api.remove(propertyPath());

      expect(await api.purgeAfterRecovery()).toMatchObject({
        failed: 0,
        purged: RECORD_AND_PROPERTY,
      });
    });

    it('attaches a document to a record and blocks its deletion', async () => {
      const record = await recorded();

      const uploaded = await api.uploadPdf(
        { recordId: record.id, recordType: resourceType },
        PDF_FILE,
      );

      expect(uploaded.status).toBe(HttpStatusEnum.CREATED);

      const document = await api.data(uploaded);

      expect(document).toMatchObject({
        recordId: record.id,
        recordType: resourceType,
      });

      const listed: { data: unknown[] } = await (
        await api.get(
          `/documents?recordType=${resourceType}&recordId=${record.id}`,
        )
      ).json();

      expect(listed.data).toEqual([document]);

      const blocked = await api.send(
        HttpMethodEnum.DELETE,
        recordPath(record.id),
      );

      expect(blocked.status).toBe(HttpStatusEnum.CONFLICT);
      expect(await api.code(blocked)).toBe('DOCUMENTS_ATTACHED');

      expect(await api.remove(`/documents/${document.id}`)).toBe(
        HttpStatusEnum.NO_CONTENT,
      );
      expect(await api.remove(recordPath(record.id))).toBe(
        HttpStatusEnum.NO_CONTENT,
      );

      // The record comes back before its document.
      const early = await api.restore(DOCUMENT, document.id);

      expect(await api.code(early)).toBe('PARENT_DELETED');
      expect((await api.restore(resourceType, record.id)).status).toBe(
        HttpStatusEnum.NO_CONTENT,
      );
      expect((await api.restore(DOCUMENT, document.id)).status).toBe(
        HttpStatusEnum.NO_CONTENT,
      );
    });
  });
}
