import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { createLocalEmailSender } from './local-email-sender.ts';

describe('local email sender', () => {
  const directories: string[] = [];

  afterEach(() => {
    for (const directory of directories.splice(0)) {
      rmSync(directory, { force: true, recursive: true });
    }
  });

  it('writes each message to its own file in the outbox', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'rent-hub-outbox-'));
    const outbox = path.join(root, 'outbox');
    const sender = createLocalEmailSender(outbox);

    directories.push(root);

    await sender.send({ subject: 'One', text: 'First', to: 'a@example.test' });
    await sender.send({ subject: 'Two', text: 'Second', to: 'b@example.test' });

    // Two messages sent in the same millisecond share a time stamp, and the
    // random part of the name then decides their order, so compare contents
    // without relying on it.
    const contents = readdirSync(outbox)
      .map((file) => readFileSync(path.join(outbox, file), 'utf8'))
      .sort();

    expect(contents).toEqual([
      'To: a@example.test\nSubject: One\n\nFirst\n',
      'To: b@example.test\nSubject: Two\n\nSecond\n',
    ]);
  });
});
