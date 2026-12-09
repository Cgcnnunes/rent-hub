import { beforeEach, describe, expect, it } from 'vitest';
import { SecondsPerEnum } from '@rent-hub/contracts';

import type { FileStorage } from './application/file-storage.ts';
import type { SqlDatabase } from './infrastructure/sql/sql-database.ts';
import { createUser, signIn } from './testing/account-helpers.ts';
import type { TestUser } from './testing/account-helpers.ts';
import { createHarness, createMemoryDatabase } from './testing/auth-harness.ts';
import type { Harness } from './testing/auth-harness.ts';
import {
  CREATE_TEST_NOTES_SQL,
  TEST_NOTE_LIFECYCLE,
  TEST_NOTE_TYPE,
  deleteTestNote,
} from './testing/test-notes.ts';
import type { TestNote } from './testing/test-notes.ts';

const RECOVERY = 30 * SecondsPerEnum.DAY;

describe('deleted items, restore, purge, and activity', () => {
  let database: SqlDatabase;
  let harness: Harness;
  let owner: TestUser;
  let guest: TestUser;
  let outsider: TestUser;
  let removedObjects: string[];
  let failingObjects: Set<string>;
  let errors: string[];

  const fileStorage: FileStorage = {
    delete(key) {
      if (failingObjects.has(key)) {
        return Promise.reject(new Error('storage unavailable'));
      }

      removedObjects.push(key);

      return Promise.resolve();
    },
    get: () => Promise.resolve(null),
    put: () => Promise.resolve(),
  };

  async function join(
    user: TestUser,
    access: Record<string, string>,
  ): Promise<void> {
    await harness.post(
      `/accounts/${owner.accountId}/invitations`,
      { access, email: user.email },
      { cookie: owner.cookie },
    );

    const accepted = await harness.post(
      '/invitations/accept',
      { token: harness.lastToken() },
      { clientAddress: user.clientAddress, cookie: user.cookie },
    );

    expect(accepted.status).toBe(200);
  }

  async function later(seconds: number): Promise<void> {
    harness.advance(seconds);

    owner = { ...owner, cookie: await signIn(harness, owner) };
  }

  function remove(note: Partial<TestNote> & { id: string }): Promise<void> {
    return deleteTestNote(database, {
      accountId: owner.accountId,
      area: 'properties',
      deletedAt: harness.now(),
      deletedByUserId: owner.userId,
      ...note,
    });
  }

  function restore(id: string, user: TestUser): Promise<Response> {
    return harness.post(
      `/accounts/${owner.accountId}/deleted-items/${TEST_NOTE_TYPE}/${id}/restore`,
      undefined,
      { cookie: user.cookie },
    );
  }

  async function listed(user: TestUser): Promise<string[]> {
    const response = await harness.get(
      `/accounts/${owner.accountId}/deleted-items`,
      user.cookie,
    );

    expect(response.status).toBe(200);

    const items: { resourceId: string }[] = (await response.json()).data;

    return items.map((item) => item.resourceId).sort();
  }

  async function activity(
    user: TestUser,
    query = '',
  ): Promise<{
    data: Record<string, unknown>[];
    page: { nextCursor: string | null };
  }> {
    const response = await harness.get(
      `/accounts/${owner.accountId}/activity${query}`,
      user.cookie,
    );

    expect(response.status).toBe(200);

    return response.json();
  }

  function rows(sql: string): Promise<Record<string, unknown>[]> {
    return database.query({ sql, values: [] });
  }

  beforeEach(async () => {
    database = createMemoryDatabase();
    removedObjects = [];
    failingObjects = new Set();
    errors = [];

    await database.batch([{ sql: CREATE_TEST_NOTES_SQL, values: [] }]);

    harness = createHarness(database, undefined, {
      fileStorage,
      logger: { error: (event) => errors.push(event), info() {} },
      resources: [TEST_NOTE_LIFECYCLE],
    });
    owner = await createUser(harness, 'owner@example.test', '198.51.100.1');
    guest = await createUser(harness, 'guest@example.test', '198.51.100.2');
    outsider = await createUser(harness, 'other@example.test', '198.51.100.3');
  });

  it('lists a deleted record with who deleted it and when it will be purged', async () => {
    await remove({ id: 'note-1' });

    const response = await harness.get(
      `/accounts/${owner.accountId}/deleted-items`,
      owner.cookie,
    );

    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({
      data: [
        {
          area: 'properties',
          associatedArea: null,
          deletedAt: '2026-03-01T10:00:00.000Z',
          deletedByUserId: owner.userId,
          label: 'Note note-1',
          parent: null,
          purgeAfter: '2026-03-31T10:00:00.000Z',
          resourceId: 'note-1',
          resourceType: TEST_NOTE_TYPE,
        },
      ],
      page: { nextCursor: null },
    });
  });

  it('keeps a record recoverable until exactly 30 days have passed', async () => {
    await remove({ id: 'early' });
    await remove({ id: 'late' });

    await later(RECOVERY - 1);

    expect(await listed(owner)).toEqual(['early', 'late']);
    expect((await restore('early', owner)).status).toBe(204);

    await later(1);

    expect(await listed(owner)).toEqual([]);
    expect((await restore('late', owner)).status).toBe(404);
    expect(
      await rows('SELECT id FROM test_notes WHERE deleted_at IS NULL'),
    ).toEqual([{ id: 'early' }]);
  });

  it('restores a record once and records the restore', async () => {
    await remove({ id: 'note-1' });

    harness.advance(1);

    expect((await restore('note-1', owner)).status).toBe(204);
    expect((await restore('note-1', owner)).status).toBe(404);
    expect(await rows('SELECT deleted_at FROM test_notes')).toEqual([
      { deleted_at: null },
    ]);
    expect(await rows('SELECT resource_id FROM deleted_items')).toEqual([]);
    expect((await activity(owner)).data.map((entry) => entry.action)).toEqual([
      'restored',
      'deleted',
    ]);
  });

  it('lets a Viewer list and only an Editor restore, per area', async () => {
    await join(guest, {
      payments: 'editor',
      properties: 'viewer',
      tenants: 'no_access',
    });
    await remove({ id: 'in-properties' });
    await remove({ area: 'payments', id: 'in-payments' });
    await remove({ area: 'tenants', id: 'in-tenants' });

    expect(await listed(guest)).toEqual(['in-payments', 'in-properties']);
    expect((await restore('in-properties', guest)).status).toBe(403);
    expect((await restore('in-tenants', guest)).status).toBe(404);
    expect((await restore('in-payments', guest)).status).toBe(204);
    expect(await listed(owner)).toEqual(['in-properties', 'in-tenants']);
  });

  it('applies the access held now, not the access held at deletion', async () => {
    await join(guest, { properties: 'editor' });
    await remove({ id: 'note-1' });

    await harness.send(
      'PATCH',
      `/accounts/${owner.accountId}/members/${guest.userId}`,
      { access: { properties: 'no_access' } },
      { cookie: owner.cookie },
    );

    expect(await listed(guest)).toEqual([]);
    expect((await restore('note-1', guest)).status).toBe(404);
  });

  it('requires access to the associated record as well as to documents', async () => {
    await join(guest, { documents: 'editor', payments: 'no_access' });
    await remove({
      area: 'documents',
      associatedArea: 'payments',
      id: 'receipt-scan',
    });
    await remove({
      area: 'documents',
      associatedArea: 'properties',
      id: 'floor-plan',
    });

    expect(await listed(guest)).toEqual(['floor-plan']);
    expect((await restore('receipt-scan', guest)).status).toBe(404);
    expect((await restore('floor-plan', guest)).status).toBe(204);
  });

  it('hides another account’s deleted records and rejects unsafe requests', async () => {
    await remove({ id: 'note-1' });

    const path = `/accounts/${owner.accountId}/deleted-items`;
    const restorePath = `${path}/${TEST_NOTE_TYPE}/note-1/restore`;

    expect((await harness.get(path, outsider.cookie)).status).toBe(404);
    expect((await restore('note-1', outsider)).status).toBe(404);
    expect(
      (
        await harness.post(
          `/accounts/${outsider.accountId}/deleted-items/${TEST_NOTE_TYPE}/note-1/restore`,
          undefined,
          { cookie: outsider.cookie },
        )
      ).status,
    ).toBe(404);
    expect((await harness.get(path)).status).toBe(401);
    expect(
      (
        await harness.post(restorePath, undefined, {
          cookie: owner.cookie,
          origin: 'https://evil.example',
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await harness.post(`${path}/unknown_type/note-1/restore`, undefined, {
          cookie: owner.cookie,
        })
      ).status,
    ).toBe(404);
    expect(await listed(owner)).toEqual(['note-1']);
  });

  it('restores the parent record before its deleted child, and never both at once', async () => {
    const parent = { resourceId: 'parent', resourceType: TEST_NOTE_TYPE };

    await remove({ id: 'child', parent });
    await remove({ id: 'parent' });

    const blocked = await restore('child', owner);

    expect(blocked.status).toBe(409);
    expect((await blocked.json()).error.code).toBe('PARENT_DELETED');
    expect((await restore('parent', owner)).status).toBe(204);
    expect(await listed(owner)).toEqual(['child']);
    expect((await restore('child', owner)).status).toBe(204);
  });

  it('purges only expired records, with their private objects, exactly once', async () => {
    await remove({ id: 'old', objectKey: 'accounts/a/old' });

    harness.advance(SecondsPerEnum.DAY);

    await remove({ id: 'recent', objectKey: 'accounts/a/recent' });

    await later(RECOVERY - SecondsPerEnum.DAY - 1);

    expect(await harness.purgeExpired()).toMatchObject({
      failed: 0,
      purged: 0,
    });

    harness.advance(1);

    expect(await harness.purgeExpired()).toMatchObject({
      failed: 0,
      purged: 1,
      waiting: 0,
    });
    expect(await harness.purgeExpired()).toMatchObject({
      failed: 0,
      purged: 0,
    });
    expect(removedObjects).toEqual(['accounts/a/old']);
    expect(await rows('SELECT id FROM test_notes')).toEqual([{ id: 'recent' }]);
    expect(await listed(owner)).toEqual(['recent']);
    expect((await activity(owner)).data[0]).toMatchObject({
      action: 'purged',
      actorUserId: null,
      resourceId: 'old',
    });
  });

  it('keeps a record whose private object could not be removed and retries it', async () => {
    await remove({ id: 'stuck', objectKey: 'accounts/a/stuck' });
    await remove({ id: 'fine', objectKey: 'accounts/a/fine' });

    failingObjects.add('accounts/a/stuck');
    await later(RECOVERY);

    expect(await harness.purgeExpired()).toMatchObject({
      failed: 1,
      purged: 1,
    });
    expect(errors).toEqual(['api.lifecycle.purge.item_failed']);
    expect(await rows('SELECT id FROM test_notes')).toEqual([{ id: 'stuck' }]);
    expect((await restore('stuck', owner)).status).toBe(404);

    failingObjects.clear();

    expect(await harness.purgeExpired()).toMatchObject({
      failed: 0,
      purged: 1,
    });
    expect(await rows('SELECT id FROM test_notes')).toEqual([]);
    expect(await rows('SELECT resource_id FROM deleted_items')).toEqual([]);
  });

  it('purges deleted children before their parent', async () => {
    const parent = { resourceId: 'parent', resourceType: TEST_NOTE_TYPE };

    await remove({ id: 'child', objectKey: 'accounts/a/child', parent });
    await remove({ id: 'parent' });

    failingObjects.add('accounts/a/child');
    harness.advance(RECOVERY);

    expect(await harness.purgeExpired()).toEqual({
      activityRemoved: 0,
      failed: 1,
      purged: 0,
      waiting: 1,
    });
    expect(await rows('SELECT id FROM test_notes ORDER BY id')).toEqual([
      { id: 'child' },
      { id: 'parent' },
    ]);

    failingObjects.clear();

    expect(await harness.purgeExpired()).toMatchObject({
      purged: 2,
      waiting: 0,
    });
    expect(await rows('SELECT id FROM test_notes')).toEqual([]);
  });

  it('reports a record of an unknown type without blocking the others', async () => {
    await remove({ id: 'known' });
    await database.batch([
      {
        sql: `INSERT INTO deleted_items
          (account_id, resource_type, resource_id, area, label, deleted_by_user_id, deleted_at, purge_after)
          VALUES (?, 'retired_type', 'x', 'properties', 'X', ?, '2026-01-01T00:00:00.000Z', '2026-01-31T00:00:00.000Z')`,
        values: [owner.accountId, owner.userId],
      },
    ]);

    harness.advance(RECOVERY);

    expect(await harness.purgeExpired()).toMatchObject({
      failed: 1,
      purged: 1,
    });
  });

  it('records account administration without personal data, visible to the owner only', async () => {
    await join(guest, {
      activity: 'viewer',
      properties: 'viewer',
      tenants: 'no_access',
    });
    await remove({ id: 'note-1' });
    await remove({ area: 'tenants', id: 'note-2' });

    const invited = await harness.post(
      `/accounts/${owner.accountId}/invitations`,
      { email: 'later@example.test' },
      { cookie: owner.cookie },
    );
    const invitationId: string = (await invited.json()).data.id;
    const invitationPath = `/accounts/${owner.accountId}/invitations/${invitationId}`;

    await harness.post(`${invitationPath}/resend`, undefined, {
      cookie: owner.cookie,
    });
    await harness.send('DELETE', invitationPath, undefined, {
      cookie: owner.cookie,
    });
    await harness.send('DELETE', invitationPath, undefined, {
      cookie: owner.cookie,
    });
    await harness.send(
      'PATCH',
      `/accounts/${owner.accountId}/members/${guest.userId}`,
      { access: { payments: 'viewer' } },
      { cookie: owner.cookie },
    );

    const seenByOwner = await activity(owner);

    expect(seenByOwner.data.map((entry) => entry.action).sort()).toEqual([
      'deleted',
      'deleted',
      'invitation_accepted',
      'invitation_created',
      'invitation_created',
      'invitation_resent',
      'invitation_revoked',
      'member_access_changed',
    ]);
    expect(JSON.stringify(seenByOwner)).not.toContain('example.test');
    expect(
      seenByOwner.data.find((entry) => entry.action === 'invitation_accepted'),
    ).toMatchObject({ actorUserId: guest.userId, area: null });
    expect(
      seenByOwner.data.find(
        (entry) => entry.action === 'member_access_changed',
      ),
    ).toMatchObject({
      actorUserId: owner.userId,
      resourceId: guest.userId,
      resourceType: 'member',
    });

    expect(
      (await activity(guest)).data.map((entry) => entry.resourceId),
    ).toEqual(['note-1']);

    harness.advance(1);

    await harness.send(
      'DELETE',
      `/accounts/${owner.accountId}/members/${guest.userId}`,
      undefined,
      { cookie: guest.cookie },
    );

    expect((await activity(owner)).data[0]).toMatchObject({
      action: 'member_removed',
      actorUserId: guest.userId,
    });
  });

  it('requires access to the activity area', async () => {
    await join(guest, { activity: 'no_access', properties: 'editor' });

    const path = `/accounts/${owner.accountId}/activity`;

    expect((await harness.get(path, guest.cookie)).status).toBe(403);
    expect((await harness.get(path, outsider.cookie)).status).toBe(404);
    expect((await harness.get(path)).status).toBe(401);
  });

  it('pages activity newest first with a cursor', async () => {
    for (const id of ['a', 'b', 'c']) {
      await remove({ id });

      harness.advance(1);
    }

    const first = await activity(owner, '?limit=2');

    expect(first.data.map((entry) => entry.resourceId)).toEqual(['c', 'b']);
    expect(first.page.nextCursor).not.toBeNull();

    const second = await activity(
      owner,
      `?limit=2&cursor=${first.page.nextCursor}`,
    );

    expect(second.data.map((entry) => entry.resourceId)).toEqual(['a']);
    expect(second.page.nextCursor).toBeNull();

    const path = `/accounts/${owner.accountId}/activity`;

    for (const query of [
      '?limit=0',
      '?limit=101',
      '?limit=ten',
      '?limit=1&limit=2',
      '?cursor=not-issued',
      '?cursor=a%20b',
      '?sort=area',
    ]) {
      expect((await harness.get(`${path}${query}`, owner.cookie)).status).toBe(
        400,
      );
    }
  });

  it('removes activity older than a year when the purge runs', async () => {
    await remove({ id: 'note-1' });

    harness.advance(365 * SecondsPerEnum.DAY);

    expect((await harness.purgeExpired()).activityRemoved).toBe(0);

    harness.advance(1);

    await harness.purgeExpired();

    expect(
      await rows("SELECT action FROM activity_logs WHERE action = 'deleted'"),
    ).toEqual([]);
  });
});
