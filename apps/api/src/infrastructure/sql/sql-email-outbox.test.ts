import { describe, expect, it } from 'vitest';

import { createMemoryDatabase } from '../../testing/index.ts';

import { createSqlEmailOutbox, latestOutboxEmail } from './sql-email-outbox.ts';

const RECIPIENT = 'ana@example.test';

function message(text: string): { subject: string; text: string; to: string } {
  return { subject: 'Confirm', text, to: RECIPIENT };
}

describe('the email outbox', () => {
  it('records emails and returns the latest for an address', async () => {
    const database = createMemoryDatabase();
    const outbox = createSqlEmailOutbox(database, {
      now: () => new Date('2026-12-11T10:00:00.000Z'),
    });

    await outbox.send(message('first'));
    await outbox.send(message('second'));

    expect(await latestOutboxEmail(database, RECIPIENT)).toBe('second');
    expect(await latestOutboxEmail(database, 'other@example.test')).toBeNull();
  });

  it('deletes emails older than seven days when it records one', async () => {
    const database = createMemoryDatabase();
    let now = new Date('2026-12-01T10:00:00.000Z');
    const outbox = createSqlEmailOutbox(database, { now: () => now });

    await outbox.send(message('old'));

    now = new Date('2026-12-08T10:00:00.001Z');

    await outbox.send({ ...message('new'), to: 'other@example.test' });

    expect(await latestOutboxEmail(database, RECIPIENT)).toBeNull();
  });
});
