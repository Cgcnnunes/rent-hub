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

    const files = readdirSync(outbox).sort();

    expect(files).toHaveLength(2);
    expect(readFileSync(path.join(outbox, files[0]), 'utf8')).toBe(
      'To: a@example.test\nSubject: One\n\nFirst\n',
    );
  });
});
