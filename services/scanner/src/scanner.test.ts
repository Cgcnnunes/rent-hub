import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createConnection, createServer } from 'node:net';
import type { AddressInfo, Server } from 'node:net';
import { after, before, beforeEach, describe, test } from 'node:test';

import { createClamd, parseScanReply, parseSignaturesDate } from './clamd.ts';
import { MAXIMUM_FILE_BYTES, createScannerServer } from './scanner-server.ts';

const VERSION = 'ClamAV 1.5.5/27850/Sun Dec 13 08:25:16 2026';

function portOf(server: { address(): AddressInfo | string | null }): number {
  const address = server.address();

  assert.ok(address !== null && typeof address === 'object');

  return address.port;
}

// Reads the chunks of one INSTREAM command, or null while more bytes must come.
function streamed(data: Buffer): Buffer | null {
  const chunks: Buffer[] = [];

  let position = 0;

  while (position + 4 <= data.byteLength) {
    const length = data.readUInt32BE(position);

    if (length === 0) return Buffer.concat(chunks);

    chunks.push(data.subarray(position + 4, position + 4 + length));
    position += 4 + length;
  }

  return null;
}

test('only a clear answer from clamd gives a verdict', () => {
  assert.deepEqual(parseScanReply('stream: OK'), { signature: null, verdict: 'clean' });
  assert.deepEqual(parseScanReply('stream: Eicar-Test-Signature FOUND'), {
    signature: 'Eicar-Test-Signature',
    verdict: 'infected',
  });
  assert.equal(
    parseScanReply('stream: Heuristics.Limits.Exceeded.MaxScanSize FOUND').verdict,
    'incomplete',
  );

  for (const reply of ['', 'INSTREAM size limit exceeded. ERROR', 'stream: OK ERROR']) {
    assert.throws(() => parseScanReply(reply), /unexpected reply/u);
  }
});

test('the date of the signatures comes from the version', () => {
  assert.equal(parseSignaturesDate(VERSION).toISOString(), '2026-12-13T08:25:16.000Z');
  assert.throws(() => parseSignaturesDate('ClamAV 1.5.5'), /unexpected reply/u);
});

describe('the scanner service with a stand-in clamd', () => {
  let daemon: Server;
  let server: ReturnType<typeof createScannerServer>;
  let base: string;
  let received: Buffer | null;
  let reply: string | null;
  let now: Date;
  let logged: string[];

  before(async () => {
    daemon = createServer((socket) => {
      let data = Buffer.alloc(0);

      socket.on('error', () => undefined);
      socket.on('data', (bytes) => {
        data = Buffer.concat([data, bytes]);

        const end = data.indexOf(0);
        const command = data.subarray(0, end).toString();

        if (command === 'zVERSION') socket.end(`${VERSION}\0`);

        if (command === 'zINSTREAM') {
          received = streamed(data.subarray(end + 1));

          if (received && reply !== null) socket.end(`${reply}\0`);
        }
      });
    });

    daemon.listen(0, '127.0.0.1');
    await once(daemon, 'listening');

    const port = portOf(daemon);

    server = createScannerServer({
      clamd: createClamd(() => createConnection(port, '127.0.0.1'), 300),
      log: (event, fields) => logged.push(JSON.stringify({ event, ...fields })),
      now: () => now,
    });

    server.listen(0, '127.0.0.1');
    await once(server, 'listening');

    base = `http://127.0.0.1:${portOf(server)}`;
  });

  after(() => {
    server.close();
    daemon.close();
  });

  beforeEach(() => {
    received = null;
    reply = 'stream: OK';
    now = new Date('2026-12-14T03:00:00Z');
    logged = [];
  });

  async function scan(content: Uint8Array<ArrayBuffer>): Promise<[number, unknown]> {
    const response = await fetch(`${base}/scan`, { body: content, method: 'POST' });

    return [response.status, await response.json()];
  }

  test('sends clamd every byte and answers with its verdict', async () => {
    const content = Uint8Array.from({ length: 200_000 }, (_value, index) => index % 251);

    assert.deepEqual(await scan(content), [200, { verdict: 'clean' }]);
    assert.ok(received?.equals(content));

    reply = 'stream: Eicar-Test-Signature FOUND';

    assert.deepEqual(await scan(content), [200, { verdict: 'infected' }]);
    assert.equal(logged.length, 2);
  });

  test('gives no verdict when clamd fails, does not answer, or stops early', async () => {
    reply = 'Can not allocate memory ERROR';
    assert.deepEqual(await scan(new Uint8Array([1])), [503, { error: 'UNAVAILABLE' }]);

    reply = null;
    assert.deepEqual(await scan(new Uint8Array([1])), [503, { error: 'UNAVAILABLE' }]);

    reply = 'stream: Heuristics.Limits.Exceeded.MaxFileSize FOUND';
    assert.deepEqual(await scan(new Uint8Array([1])), [422, { error: 'INCOMPLETE' }]);
  });

  test('refuses an empty file and one that is too large without scanning it', async () => {
    assert.deepEqual(await scan(new Uint8Array(0)), [422, { error: 'EMPTY' }]);
    assert.equal((await scan(new Uint8Array(MAXIMUM_FILE_BYTES + 1)))[0], 413);
    assert.equal(received, null);
  });

  test('stops giving verdicts when the signatures are too old', async () => {
    now = new Date('2026-12-28T08:25:17Z');

    assert.deepEqual(await scan(new Uint8Array([1])), [503, { error: 'SIGNATURES_OUTDATED' }]);
    assert.equal((await fetch(`${base}/health`)).status, 503);

    now = new Date('2026-12-27T08:25:16Z');

    const health = await fetch(`${base}/health`);

    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { signatures: '2026-12-13T08:25:16.000Z' });
  });

  test('answers nothing else', async () => {
    assert.equal((await fetch(`${base}/`)).status, 404);
    assert.equal((await fetch(`${base}/scan`)).status, 404);
  });
});
