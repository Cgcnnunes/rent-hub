import {
  DOCUMENT_MAXIMUM_BYTES,
  DOCUMENT_NAME_MAXIMUM_LENGTH,
  HttpHeaderEnum,
  SecondsPerEnum,
} from '@rent-hub/contracts';
import { beforeEach, describe, expect, it } from 'vitest';

import type { MalwareScanner, ScanVerdict } from './application/index.ts';
import type { SqlDatabase } from './infrastructure/sql/index.ts';
import {
  CLIENT_ADDRESS,
  RECOVERY_SECONDS,
  TEST_APP_ORIGIN,
  TEST_BASE_URL,
  createAccountApi,
  createHarness,
  createMemoryDatabase,
  createMemoryFileStorage,
  createTestUsers,
  signIn,
} from './testing/index.ts';
import type { Harness, MemoryFileStorage, TestUser } from './testing/index.ts';

const PDF = 'application/pdf';
const PNG = 'image/png';
const PNG_START = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const HOUSE = {
  address: 'Rua das Flores',
  locality: 'Lisboa',
  name: 'Casa Alfama',
  postalCode: '1100-123',
};

const NON_RENEWAL = { intendedEndDate: '2026-12-31', noticeSentDate: '2026-08-15' };
const NON_RENEWAL_LETTER = { letterType: 'non_renewal' };

type Data = Record<string, unknown> & { id: string };

interface Upload {
  // The size the request declares; tests send none unless given, as a chunked body does.
  declaredBytes?: number;
  // Whose account the file goes to; the owner's unless given.
  account?: TestUser;
  body?: Uint8Array<ArrayBuffer> | null;
  // Further query parameters, such as which letter the file is.
  letter?: Record<string, string>;
  mediaType?: string | null;
  name?: string | null;
  origin?: string | null;
  recordId?: string;
  recordType?: string;
  user?: TestUser;
}

function pdf(text = 'recibo de renda'): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(`%PDF-1.7\n${text}`);
}

describe('documents', () => {
  let database: SqlDatabase;
  let harness: Harness;
  let owner: TestUser;
  let guest: TestUser;
  let outsider: TestUser;
  let houseId: string;
  let anaId: string;
  let fileStorage: MemoryFileStorage;
  let scanned: number;
  let verdict: ScanVerdict | 'unavailable';

  const { activity, code, created, data, fields, get, join, path, remove, send } = createAccountApi(
    {
      database: () => database,
      guest: () => guest,
      harness: () => harness,
      owner: () => owner,
    },
  );

  const malwareScanner: MalwareScanner = {
    scan() {
      scanned += 1;

      return verdict === 'unavailable'
        ? Promise.reject(new Error('scanner down'))
        : Promise.resolve(verdict);
    },
  };

  function upload(options: Upload = {}, target: Harness = harness): Promise<Response> {
    const user = options.user ?? owner;

    const headers = new Headers();

    const origin = options.origin === undefined ? TEST_APP_ORIGIN : options.origin;

    const mediaType = options.mediaType === undefined ? PDF : options.mediaType;

    const name = options.name === undefined ? 'Recibo março.pdf' : options.name;

    if (user.cookie) headers.set('cookie', user.cookie);

    if (origin !== null) headers.set('origin', origin);

    if (mediaType !== null) headers.set('content-type', mediaType);

    if (options.declaredBytes !== undefined) {
      headers.set(HttpHeaderEnum.CONTENT_LENGTH, String(options.declaredBytes));
    }

    if (name !== null) {
      headers.set(HttpHeaderEnum.DOCUMENT_NAME, encodeURIComponent(name));
    }

    const query = new URLSearchParams({
      recordId: options.recordId ?? houseId,
      recordType: options.recordType ?? 'property',
      ...options.letter,
    });

    return target.handler(
      new Request(`${TEST_BASE_URL}${path('/documents', options.account)}?${query.toString()}`, {
        body: options.body === undefined ? pdf() : options.body,
        headers,
        method: 'POST',
      }),
      { clientAddress: CLIENT_ADDRESS },
    );
  }

  async function uploaded(options: Upload = {}): Promise<Data> {
    const response = await upload(options);

    expect(response.status).toBe(201);

    return data(response);
  }

  async function list(suffix = '', user: TestUser = owner): Promise<Data[]> {
    const response = await get(`/documents${suffix}`, user);

    expect(response.status).toBe(200);

    const json: { data: Data[] } = await response.json();

    return json.data;
  }

  async function draftContract(): Promise<string> {
    const contract = await created('/contracts', {
      endDate: '2026-12-31',
      propertyId: houseId,
      startDate: '2026-01-01',
      tenantIds: [anaId],
    });

    return contract.id;
  }

  // A signed contract that renews, with its non-renewal recorded and a rent change proposed.
  async function announcedContract(): Promise<{ contractId: string; rentChangeId: string }> {
    const contract = await created('/contracts', {
      endDate: '2026-12-31',
      propertyId: houseId,
      renewalMonths: 12,
      rentAmount: 45_000,
      rentFrequency: 'monthly',
      startDate: '2026-01-01',
      tenantIds: [anaId],
    });

    const contractPath = `/contracts/${contract.id}`;

    expect((await send('POST', `${contractPath}/sign`, {})).status).toBe(200);
    expect((await send('PUT', `${contractPath}/non-renewal`, NON_RENEWAL)).status).toBe(200);

    const proposed = await send('POST', `${contractPath}/rent-changes`, {
      effectiveDate: '2026-11-01',
      newAmount: 50_000,
    });

    expect(proposed.status).toBe(201);

    const ledger: { data: { rentChanges: { id: string }[] } } = await proposed.json();

    return { contractId: contract.id, rentChangeId: ledger.data.rentChanges[0].id };
  }

  function letterOf(recordId: string, letter: Record<string, string>): Upload {
    return { letter, recordId, recordType: 'contract' };
  }

  async function otherAccountProperty(): Promise<string> {
    const response = await harness.post(path('/properties', outsider), HOUSE, {
      cookie: outsider.cookie,
    });

    expect(response.status).toBe(201);

    return (await data(response)).id;
  }

  beforeEach(async () => {
    database = createMemoryDatabase();
    fileStorage = createMemoryFileStorage();
    scanned = 0;
    verdict = 'clean';

    harness = createHarness(database, undefined, {
      fileStorage,
      malwareScanner,
    });

    ({ guest, outsider, owner } = await createTestUsers(harness));

    houseId = (await created('/properties', HOUSE)).id;

    anaId = (await created('/tenants', { name: 'Ana Silva' })).id;
  });

  describe('uploading', () => {
    it('stores a checked file and returns its details without the storage key', async () => {
      const document = await uploaded();

      expect(document).toEqual({
        createdAt: harness.now().toISOString(),
        id: document.id,
        letterType: null,
        mediaType: PDF,
        name: 'Recibo março.pdf',
        recordId: houseId,
        recordType: 'property',
        rentChangeId: null,
        sizeBytes: pdf().byteLength,
        updatedAt: harness.now().toISOString(),
        uploadedByUserId: owner.userId,
      });

      expect(scanned).toBe(1);

      expect([...fileStorage.files.keys()]).toEqual([
        `accounts/${owner.accountId}/documents/${document.id}`,
      ]);

      expect(await data(get(`/documents/${document.id}`))).toEqual(document);
    });

    it('accepts images and attaches to tenants and contracts', async () => {
      const contractId = await draftContract();

      const photo = await uploaded({
        body: new Uint8Array(PNG_START),
        mediaType: PNG,
        name: 'Vistoria.png',
        recordId: anaId,
        recordType: 'tenant',
      });

      const contract = await uploaded({
        recordId: contractId,
        recordType: 'contract',
      });

      expect(photo.mediaType).toBe(PNG);
      expect(contract.recordType).toBe('contract');
    });

    it('refuses every upload while no scanner is configured', async () => {
      const unscanned = createHarness(database, undefined, { fileStorage });

      const response = await upload({}, unscanned);

      expect(response.status).toBe(503);
      expect(await code(response)).toBe('UPLOADS_UNAVAILABLE');
      expect(fileStorage.files.size).toBe(0);

      const status = await unscanned.get(path('/documents/status'), owner.cookie);

      expect(await data(status)).toMatchObject({ uploadsAvailable: false });
    });

    it('keeps nothing when the scanner finds malware', async () => {
      verdict = 'infected';

      const response = await upload();

      expect(response.status).toBe(422);
      expect(await code(response)).toBe('FILE_REJECTED');
      expect(fileStorage.files.size).toBe(0);
      expect(await list()).toEqual([]);
    });

    it('keeps nothing when the file could not be checked', async () => {
      verdict = 'unavailable';

      const response = await upload();

      expect(response.status).toBe(503);
      expect(await code(response)).toBe('SCAN_UNAVAILABLE');
      expect(fileStorage.files.size).toBe(0);
      expect(await list()).toEqual([]);
    });

    it('refuses a file that does not fit, counting every account and deleted documents', async () => {
      const size = pdf().byteLength;

      const limited = createHarness(database, undefined, {
        fileStorage,
        malwareScanner,
        maximumStoredBytes: size * 2,
      });

      const first = await uploaded();

      const otherId = await otherAccountProperty();

      expect(
        (await upload({ account: outsider, recordId: otherId, user: outsider }, limited)).status,
      ).toBe(201);
      expect(await remove(`/documents/${first.id}`)).toBe(204);

      const scansBefore = scanned;

      const response = await upload({}, limited);

      expect(response.status).toBe(507);
      expect(await code(response)).toBe('STORAGE_FULL');
      expect(scanned).toBe(scansBefore);
      expect(fileStorage.files.size).toBe(2);
    });

    it('refuses a type outside PDF, JPEG, and PNG', async () => {
      const response = await upload({ mediaType: 'text/html' });

      expect(response.status).toBe(415);
      expect(await code(response)).toBe('UNSUPPORTED_MEDIA_TYPE');
    });

    it('refuses content that is not what it claims to be', async () => {
      const mismatch = [{ code: 'CONTENT_MISMATCH', field: 'file' }];

      const disguised = await upload({
        body: new TextEncoder().encode('<script>alert(1)</script>'),
      });

      expect(await fields(disguised)).toEqual(mismatch);
      expect(await fields(await upload({ mediaType: PNG }))).toEqual(mismatch);
      expect(scanned).toBe(0);
      expect(fileStorage.files.size).toBe(0);
    });

    it('refuses an empty file', async () => {
      const required = [{ code: 'REQUIRED', field: 'file' }];

      expect(await fields(await upload({ body: null }))).toEqual(required);

      expect(await fields(await upload({ body: new Uint8Array(0) }))).toEqual(required);
    });

    it('accepts a file at the size limit and refuses one byte more', async () => {
      const atLimit = new Uint8Array(DOCUMENT_MAXIMUM_BYTES);

      atLimit.set(pdf());

      expect((await upload({ body: atLimit })).status).toBe(201);

      const tooLarge = new Uint8Array(DOCUMENT_MAXIMUM_BYTES + 1);

      tooLarge.set(pdf());

      const response = await upload({ body: tooLarge });

      expect(response.status).toBe(413);
      expect(await code(response)).toBe('FILE_TOO_LARGE');
      expect(scanned).toBe(1);
      expect(fileStorage.files.size).toBe(1);
    });

    it('reads a body of a declared size, and refuses one declared over the limit', async () => {
      const document = await uploaded({ declaredBytes: pdf().byteLength });

      const response = await get(`/documents/${document.id}/content`);

      expect(new Uint8Array(await response.arrayBuffer())).toEqual(pdf());

      const tooLarge = await upload({ declaredBytes: DOCUMENT_MAXIMUM_BYTES + 1 });

      expect(tooLarge.status).toBe(413);
      expect(scanned).toBe(1);
    });

    it('refuses names that are missing, too long, or carry a path', async () => {
      expect(await fields(await upload({ name: null }))).toEqual([
        { code: 'REQUIRED', field: 'name' },
      ]);

      for (const name of [
        '../../etc/passwd',
        'a'.repeat(DOCUMENT_NAME_MAXIMUM_LENGTH + 1),
        'x\r\ny.pdf',
      ]) {
        expect(await fields(await upload({ name }))).toEqual([{ code: 'INVALID', field: 'name' }]);
      }
    });

    it('refuses a record that is unknown, deleted, or in another account', async () => {
      const missing = [{ code: 'NOT_FOUND', field: 'recordId' }];

      const otherId = await otherAccountProperty();

      // A tenant identifier is not a property.
      for (const recordId of ['unknown', anaId, otherId]) {
        expect(await fields(await upload({ recordId }))).toEqual(missing);
      }

      expect(await remove(`/tenants/${anaId}`)).toBe(204);

      expect(await fields(await upload({ recordId: anaId, recordType: 'tenant' }))).toEqual(
        missing,
      );

      expect(await fields(await upload({ recordType: 'notification' }))).toEqual([
        { code: 'INVALID', field: 'recordType' },
      ]);

      expect(fileStorage.files.size).toBe(0);
    });

    it('needs a session, the application origin, and membership', async () => {
      expect((await upload({ origin: 'https://evil.example' })).status).toBe(403);

      expect((await upload({ origin: null })).status).toBe(403);
      expect((await upload({ user: outsider })).status).toBe(404);
      expect((await upload({ user: { ...owner, cookie: '' } })).status).toBe(401);

      expect(fileStorage.files.size).toBe(0);
    });
  });

  describe('reading', () => {
    it('downloads the content as an attachment that the browser may not run', async () => {
      const document = await uploaded({ name: 'Contrato (cópia)' });

      const response = await get(`/documents/${document.id}/content`);

      expect(response.status).toBe(200);
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(pdf());
      expect(response.headers.get('content-type')).toBe(PDF);
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
      expect(response.headers.get('cache-control')).toBe('no-store');

      expect(response.headers.get('content-length')).toBe(String(pdf().byteLength));

      expect(response.headers.get('content-security-policy')).toBe("default-src 'none'; sandbox");

      expect(response.headers.get('content-disposition')).toBe(
        "attachment; filename*=UTF-8''Contrato%20%28c%C3%B3pia%29.pdf",
      );
    });

    it('lists the newest first and filters by record', async () => {
      const first = await uploaded({ name: 'Primeiro.pdf' });

      harness.advance(SecondsPerEnum.MINUTE);

      const second = await uploaded({
        name: 'Segundo.pdf',
        recordId: anaId,
        recordType: 'tenant',
      });

      expect((await list()).map((document) => document.id)).toEqual([second.id, first.id]);

      expect(await list('?recordType=tenant')).toEqual([second]);

      expect(await list(`?recordType=property&recordId=${houseId}`)).toEqual([first]);

      expect(await list(`?recordType=tenant&recordId=${houseId}`)).toEqual([]);
    });

    it('gives the list page by page, also when documents share a moment or are deleted', async () => {
      const made = [await uploaded({ name: '1.pdf' }), await uploaded({ name: '2.pdf' })];

      harness.advance(SecondsPerEnum.MINUTE);

      made.push(await uploaded({ name: '3.pdf' }));

      const expected = (await list()).map((document) => document.id);

      expect(expected).toHaveLength(made.length);

      const seen: string[] = [];

      let cursor: string | null = null;

      do {
        const query = new URLSearchParams({ limit: '1', ...(cursor ? { cursor } : {}) });

        const response = await get(`/documents?${query.toString()}`);

        const page: { data: Data[]; page: { nextCursor: string | null } } = await response.json();

        expect(page.data).toHaveLength(1);

        seen.push(page.data[0].id);

        cursor = page.page.nextCursor;
      } while (cursor);

      expect(seen).toEqual(expected);

      // The next page still follows a document deleted after it was listed.
      expect(await remove(`/documents/${expected[0]}`)).toBe(204);

      expect((await list(`?cursor=${expected[0]}`)).map((document) => document.id)).toEqual(
        expected.slice(1),
      );
    });

    it('refuses a page it did not offer', async () => {
      const contract = await draftContract();

      const hidden = await uploaded({ recordId: contract, recordType: 'contract' });

      await join({ contracts: 'no_access', documents: 'viewer' });

      for (const query of [
        'limit=0',
        'limit=101',
        'limit=x',
        'cursor=unknown',
        'limit=1&limit=2',
      ]) {
        expect((await get(`/documents?${query}`)).status).toBe(400);
      }

      expect((await get(`/documents?cursor=${hidden.id}`, guest)).status).toBe(400);
      expect((await get(`/documents?cursor=${hidden.id}`)).status).toBe(200);
    });

    it('refuses filters it does not know', async () => {
      for (const query of [
        '?recordType=notification',
        `?recordId=${houseId}`,
        '?name=x',
        '?recordType=tenant&recordType=property',
      ]) {
        expect((await get(`/documents${query}`)).status).toBe(400);
      }
    });

    it('reports the usage of the account alone and whether uploads work', async () => {
      const kept = await uploaded();

      const removed = await uploaded({ body: pdf('outro') });

      expect(await remove(`/documents/${removed.id}`)).toBe(204);

      // The file of a deleted document still takes space until it is purged.
      expect(await data(get('/documents/status'))).toEqual({
        documentCount: 1,
        uploadsAvailable: true,
        usedBytes: Number(kept.sizeBytes) + Number(removed.sizeBytes),
      });

      const elsewhere = await harness.get(path('/documents/status', outsider), outsider.cookie);

      expect(await data(elsewhere)).toEqual({
        documentCount: 0,
        uploadsAvailable: true,
        usedBytes: 0,
      });
    });
  });

  describe('letters of a contract', () => {
    async function contractWithLetters() {
      const { contractId, rentChangeId } = await announcedContract();

      const notice = await uploaded(letterOf(contractId, NON_RENEWAL_LETTER));

      const increase = await uploaded(
        letterOf(contractId, { letterType: 'rent_change', rentChangeId }),
      );

      return { contractId, increase, notice, rentChangeId };
    }

    it('links a file to the non-renewal and to one rent change', async () => {
      const { contractId, increase, notice, rentChangeId } = await contractWithLetters();

      expect(notice).toMatchObject({ letterType: 'non_renewal', rentChangeId: null });
      expect(increase).toMatchObject({ letterType: 'rent_change', rentChangeId });

      const listed = await list(`?recordType=contract&recordId=${contractId}`);

      expect(listed).toHaveLength(2);
      expect(listed).toEqual(expect.arrayContaining([notice, increase]));
    });

    it('refuses a letter of something that the contract does not have', async () => {
      const { contractId, rentChangeId } = await announcedContract();

      const draft = await draftContract();

      const missing = [{ code: 'NOT_FOUND', field: 'letterType' }];

      for (const letter of [
        letterOf(draft, NON_RENEWAL_LETTER),
        letterOf(draft, { letterType: 'rent_change', rentChangeId }),
        letterOf(contractId, { letterType: 'rent_change', rentChangeId: 'unknown' }),
      ]) {
        expect(await fields(await upload(letter))).toEqual(missing);
      }

      expect(scanned).toBe(0);
    });

    it('refuses a letter that is not described well', async () => {
      const { contractId, rentChangeId } = await announcedContract();

      const badType = [{ code: 'INVALID', field: 'letterType' }];

      const badChange = [{ code: 'INVALID', field: 'rentChangeId' }];

      expect(await fields(await upload({ letter: NON_RENEWAL_LETTER }))).toEqual(badType);
      expect(await fields(await upload(letterOf(contractId, { letterType: 'x' })))).toEqual(
        badType,
      );

      const letters: Record<string, string>[] = [
        { letterType: 'rent_change' },
        { ...NON_RENEWAL_LETTER, rentChangeId },
        { rentChangeId },
      ];

      for (const letter of letters) {
        expect(await fields(await upload(letterOf(contractId, letter)))).toEqual(badChange);
      }
    });

    it('keeps the link when the letter is renamed and drops it when it is moved', async () => {
      const { contractId } = await announcedContract();

      const letter = await uploaded(letterOf(contractId, NON_RENEWAL_LETTER));

      const renamed = await send('PATCH', `/documents/${letter.id}`, {
        name: 'Carta.pdf',
        recordId: contractId,
        recordType: 'contract',
      });

      expect(await data(renamed)).toMatchObject({ letterType: 'non_renewal' });

      const moved = await send('PATCH', `/documents/${letter.id}`, {
        recordId: houseId,
        recordType: 'property',
      });

      expect(await data(moved)).toMatchObject({ letterType: null });
      expect(await data(get(`/documents/${letter.id}`))).toMatchObject({ letterType: null });
    });

    it('keeps the file as an ordinary document when the non-renewal is withdrawn', async () => {
      const { contractId, increase, notice } = await contractWithLetters();

      const nonRenewal = `/contracts/${contractId}/non-renewal`;

      // Correcting its date does not take the non-renewal back.
      await send('PUT', nonRenewal, { ...NON_RENEWAL, noticeSentDate: '2026-08-20' });

      expect(await data(get(`/documents/${notice.id}`))).toEqual(notice);

      expect((await send('DELETE', nonRenewal, undefined)).status).toBe(200);

      expect(await data(get(`/documents/${notice.id}`))).toEqual({ ...notice, letterType: null });
      expect(await data(get(`/documents/${increase.id}`))).toEqual(increase);

      // A contract that goes back to draft loses its rent changes.
      expect((await send('POST', `/contracts/${contractId}/return-to-draft`, {})).status).toBe(200);

      expect(await data(get(`/documents/${increase.id}`))).toEqual({
        ...increase,
        letterType: null,
        rentChangeId: null,
      });
    });

    it('needs access to contracts to add or see a letter', async () => {
      const { contractId } = await announcedContract();

      const letter = await uploaded(letterOf(contractId, NON_RENEWAL_LETTER));

      await join({ contracts: 'no_access', documents: 'editor', payments: 'editor' });

      const refused = await upload({ ...letterOf(contractId, NON_RENEWAL_LETTER), user: guest });

      expect(refused.status).toBe(403);
      expect(await list('', guest)).toEqual([]);
      expect((await get(`/documents/${letter.id}`, guest)).status).toBe(404);
    });
  });

  describe('access', () => {
    it('hides everything from another account', async () => {
      const document = await uploaded();

      for (const suffix of [
        '/documents',
        '/documents/status',
        `/documents/${document.id}`,
        `/documents/${document.id}/content`,
      ]) {
        expect((await get(suffix, outsider)).status).toBe(404);
      }

      expect(await remove(`/documents/${document.id}`, outsider)).toBe(404);

      // The identifier of this document means nothing inside the other account.
      const viaOwnAccount = await harness.get(
        path(`/documents/${document.id}/content`, outsider),
        outsider.cookie,
      );

      expect(viaOwnAccount.status).toBe(404);
    });

    it('refuses a member without access to documents', async () => {
      const document = await uploaded();

      await join({ documents: 'no_access', properties: 'editor' });

      for (const suffix of [
        '/documents',
        '/documents/status',
        `/documents/${document.id}`,
        `/documents/${document.id}/content`,
      ]) {
        expect((await get(suffix, guest)).status).toBe(403);
      }

      expect((await upload({ user: guest })).status).toBe(403);
    });

    it('shows a viewer only the documents of records they may see', async () => {
      const ofHouse = await uploaded();

      const ofTenant = await uploaded({
        recordId: anaId,
        recordType: 'tenant',
      });

      await join({
        documents: 'viewer',
        properties: 'viewer',
        tenants: 'no_access',
      });

      expect(await list('', guest)).toEqual([ofHouse]);
      expect(await list('?recordType=tenant', guest)).toEqual([]);

      expect((await get(`/documents/${ofHouse.id}/content`, guest)).status).toBe(200);

      // Reported as missing, not as forbidden, so its existence is not revealed.
      for (const suffix of ['', '/content']) {
        expect((await get(`/documents/${ofTenant.id}${suffix}`, guest)).status).toBe(404);
      }

      expect(await remove(`/documents/${ofTenant.id}`, guest)).toBe(404);
    });

    it('lets a viewer read but not upload, rename, or delete', async () => {
      const document = await uploaded();

      await join({ documents: 'viewer', properties: 'editor' });

      expect((await upload({ user: guest })).status).toBe(403);

      const renamed = await send('PATCH', `/documents/${document.id}`, { name: 'x.pdf' }, guest);

      expect(renamed.status).toBe(403);
      expect(await remove(`/documents/${document.id}`, guest)).toBe(403);
      expect(await list()).toEqual([document]);
    });

    it('lets a documents editor who can only view the record upload and delete', async () => {
      await join({
        documents: 'editor',
        properties: 'viewer',
        tenants: 'no_access',
      });

      const document = await uploaded({ user: guest });

      expect(document.uploadedByUserId).toBe(guest.userId);

      // The tenants area is closed to this member.
      const closed = await upload({
        recordId: anaId,
        recordType: 'tenant',
        user: guest,
      });

      expect(closed.status).toBe(403);
      expect(await remove(`/documents/${document.id}`, guest)).toBe(204);
    });
  });

  describe('changing', () => {
    it('renames a document', async () => {
      const document = await uploaded();

      harness.advance(SecondsPerEnum.MINUTE);

      const renamed = await send('PATCH', `/documents/${document.id}`, {
        name: '  Recibo de março.pdf ',
      });

      expect(renamed.status).toBe(200);

      expect(await data(renamed)).toEqual({
        ...document,
        name: 'Recibo de março.pdf',
        updatedAt: harness.now().toISOString(),
      });
    });

    it('moves a document to another record', async () => {
      const document = await uploaded();

      const moved = await send('PATCH', `/documents/${document.id}`, {
        recordId: anaId,
        recordType: 'tenant',
      });

      expect(await data(moved)).toMatchObject({
        name: document.name,
        recordId: anaId,
        recordType: 'tenant',
      });

      expect(await list(`?recordType=property&recordId=${houseId}`)).toEqual([]);
    });

    it('validates what is changed', async () => {
      const document = await uploaded();

      const cases: [unknown, unknown[]][] = [
        [{}, [{ code: 'REQUIRED', field: 'body' }]],
        [{ name: '' }, [{ code: 'REQUIRED', field: 'name' }]],
        [{ name: 'a/b.pdf' }, [{ code: 'INVALID', field: 'name' }]],
        [{ recordId: anaId }, [{ code: 'INVALID', field: 'recordType' }]],
        [{ recordType: 'tenant' }, [{ code: 'INVALID', field: 'recordId' }]],
        [{ size: 1 }, [{ code: 'UNKNOWN_FIELD', field: 'size' }]],
        [{ recordId: 'unknown', recordType: 'tenant' }, [{ code: 'NOT_FOUND', field: 'recordId' }]],
      ];

      for (const [body, expected] of cases) {
        const response = await send('PATCH', `/documents/${document.id}`, body);

        expect(await fields(response)).toEqual(expected);
      }
    });

    it('needs to see both records to move a document', async () => {
      const document = await uploaded();

      const ofTenant = await uploaded({
        recordId: anaId,
        recordType: 'tenant',
      });

      await join({
        documents: 'editor',
        properties: 'viewer',
        tenants: 'no_access',
      });

      const blocked = await send(
        'PATCH',
        `/documents/${document.id}`,
        { recordId: anaId, recordType: 'tenant' },
        guest,
      );

      expect(blocked.status).toBe(403);

      const hidden = await send(
        'PATCH',
        `/documents/${ofTenant.id}`,
        { recordId: houseId, recordType: 'property' },
        guest,
      );

      expect(hidden.status).toBe(404);
    });
  });

  describe('deleting and restoring', () => {
    async function restore(documentId: string, user: TestUser = owner): Promise<Response> {
      return send('POST', `/deleted-items/document/${documentId}/restore`, undefined, user);
    }

    async function deletedItems(user: TestUser = owner): Promise<unknown[]> {
      const json: { data: unknown[] } = await (await get('/deleted-items', user)).json();

      return json.data;
    }

    it('keeps the file while the document can be restored', async () => {
      const document = await uploaded();

      expect(await remove(`/documents/${document.id}`)).toBe(204);

      expect(await list()).toEqual([]);
      expect((await get(`/documents/${document.id}`)).status).toBe(404);
      expect((await get(`/documents/${document.id}/content`)).status).toBe(404);
      expect(await remove(`/documents/${document.id}`)).toBe(404);
      expect(fileStorage.files.size).toBe(1);

      expect(await deletedItems()).toEqual([
        expect.objectContaining({
          area: 'documents',
          associatedArea: 'properties',
          label: document.name,
          parent: { resourceId: houseId, resourceType: 'property' },
          resourceId: document.id,
          resourceType: 'document',
        }),
      ]);

      expect((await restore(document.id)).status).toBe(204);
      expect(await list()).toEqual([document]);
      expect((await get(`/documents/${document.id}/content`)).status).toBe(200);
    });

    it('removes the file when the recovery period ends', async () => {
      const document = await uploaded();

      await remove(`/documents/${document.id}`);

      harness.advance(RECOVERY_SECONDS - 1);

      expect(await harness.purgeExpired()).toMatchObject({ purged: 0 });
      expect(fileStorage.files.size).toBe(1);

      harness.advance(1);

      expect(await harness.purgeExpired()).toMatchObject({
        failed: 0,
        purged: 1,
      });

      // The session ended during the recovery period.
      owner.cookie = await signIn(harness, owner);

      expect(fileStorage.files.size).toBe(0);
      expect((await restore(document.id)).status).toBe(404);

      expect(await data(get('/documents/status'))).toMatchObject({
        usedBytes: 0,
      });
    });

    it('keeps the document row until its file is really gone', async () => {
      const document = await uploaded();

      await remove(`/documents/${document.id}`);

      harness.advance(RECOVERY_SECONDS);
      fileStorage.failDeletes = true;
      owner.cookie = await signIn(harness, owner);

      expect(await harness.purgeExpired()).toMatchObject({
        failed: 1,
        purged: 0,
      });

      expect(await data(get('/documents/status'))).toMatchObject({
        usedBytes: document.sizeBytes,
      });

      fileStorage.failDeletes = false;

      expect(await harness.purgeExpired()).toMatchObject({
        failed: 0,
        purged: 1,
      });

      expect(fileStorage.files.size).toBe(0);
    });

    it('stops a contract and a tenant from being deleted while documents are attached', async () => {
      const contractId = await draftContract();

      // A tenant without a contract, which would otherwise keep them from being deleted.
      const ruiId = (await created('/tenants', { name: 'Rui Costa' })).id;

      const targets: [string, string, string][] = [
        ['contract', contractId, `/contracts/${contractId}`],
        ['tenant', ruiId, `/tenants/${ruiId}`],
      ];

      for (const [recordType, recordId, suffix] of targets) {
        const document = await uploaded({ recordId, recordType });

        const blocked = await send('DELETE', suffix);

        expect(blocked.status).toBe(409);
        expect(await code(blocked)).toBe('DOCUMENTS_ATTACHED');

        await remove(`/documents/${document.id}`);

        // A deleted document that can still be restored no longer blocks.
        expect(await remove(suffix)).toBe(204);
      }
    });

    it('stops a property from being deleted, but not from being archived', async () => {
      const document = await uploaded();

      expect(await code(send('DELETE', `/properties/${houseId}`))).toBe('DOCUMENTS_ATTACHED');

      for (const action of ['archive', 'unarchive']) {
        expect((await send('POST', `/properties/${houseId}/${action}`)).status).toBe(200);
      }

      // Moving the document away frees the property as well.
      const elsewhere = await created('/properties', {
        ...HOUSE,
        name: 'Outra',
      });

      await send('PATCH', `/documents/${document.id}`, {
        recordId: elsewhere.id,
        recordType: 'property',
      });

      expect(await remove(`/properties/${houseId}`)).toBe(204);
    });

    it('restores the record before the document, and never both at once', async () => {
      const document = await uploaded({
        recordId: anaId,
        recordType: 'tenant',
      });

      await remove(`/documents/${document.id}`);
      await remove(`/tenants/${anaId}`);

      const early = await restore(document.id);

      expect(early.status).toBe(409);
      expect(await code(early)).toBe('PARENT_DELETED');

      const tenant = await send('POST', `/deleted-items/tenant/${anaId}/restore`);

      expect(tenant.status).toBe(204);
      expect(await list()).toEqual([]);

      expect((await restore(document.id)).status).toBe(204);
      expect(await list()).toEqual([document]);
    });

    it('purges the document before the record it belonged to', async () => {
      const document = await uploaded({
        recordId: anaId,
        recordType: 'tenant',
      });

      await remove(`/documents/${document.id}`);
      await remove(`/tenants/${anaId}`);

      harness.advance(RECOVERY_SECONDS);

      expect(await harness.purgeExpired()).toMatchObject({
        failed: 0,
        purged: 2,
      });

      expect(fileStorage.files.size).toBe(0);
    });

    it('applies current access to deleted documents', async () => {
      const document = await uploaded();

      await remove(`/documents/${document.id}`);

      await join({ documents: 'editor', properties: 'no_access' });

      // Without access to properties the document stays hidden.
      expect(await deletedItems(guest)).toEqual([]);
      expect((await restore(document.id, guest)).status).toBe(404);
    });

    it('records who uploaded, changed, and deleted a document', async () => {
      const document = await uploaded();

      harness.advance(SecondsPerEnum.MINUTE);

      await send('PATCH', `/documents/${document.id}`, { name: 'Novo.pdf' });

      harness.advance(SecondsPerEnum.MINUTE);

      await remove(`/documents/${document.id}`);

      const actions = (await activity('document')).map((entry) => [
        entry.action,
        entry.area,
        entry.actorUserId,
      ]);

      expect(actions).toEqual([
        ['deleted', 'documents', owner.userId],
        ['updated', 'documents', owner.userId],
        ['created', 'documents', owner.userId],
      ]);
    });
  });
});
