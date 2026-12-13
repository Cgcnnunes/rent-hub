import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

// Builds the image, runs it with the memory and processor planned for Cloud Run, and checks it with
// real signatures. It needs Docker.

const SERVICE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const IMAGE = 'rent-hub-scanner:check';

const CONTAINER = 'rent-hub-scanner-check';

const MEMORY = '4g';

const PROCESSORS = '1';

const PORT = 8089;

const BASE_URL = `http://127.0.0.1:${PORT}`;

const START_TIMEOUT_MILLISECONDS = 180_000;

const POLL_MILLISECONDS = 500;

const MILLISECONDS_PER_SECOND = 1_000;

const BYTES_PER_MEGABYTE = 1_000_000;

// The largest file the API accepts.
const LARGEST_UPLOAD_BYTES = 20_971_520;

const PDF_START = '%PDF-1.7\n';

// The harmless file that every scanner reports, in two parts so that no scanner reports this one.
const TEST_FILE = [
  'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD',
  '-ANTIVIRUS-TEST-FILE!$H+H*',
].join('');

function docker(...options: string[]): string {
  // Docker is taken from the runner's PATH on purpose, as the repository's other tooling does.
  // eslint-disable-next-line sonarjs/no-os-command-from-path
  return execFileSync('docker', options, {
    cwd: SERVICE_ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  }).trim();
}

const seconds = (since: number): string =>
  ((performance.now() - since) / MILLISECONDS_PER_SECOND).toFixed(1);

async function untilHealthy(): Promise<unknown> {
  const deadline = performance.now() + START_TIMEOUT_MILLISECONDS;

  while (performance.now() < deadline) {
    const response = await fetch(`${BASE_URL}/health`).catch(() => null);

    if (response?.ok) return response.json();

    await wait(POLL_MILLISECONDS);
  }

  throw new Error('The scanner did not become healthy in time');
}

async function verdictOf(name: string, content: Uint8Array<ArrayBuffer>): Promise<unknown> {
  const started = performance.now();

  const response = await fetch(`${BASE_URL}/scan`, { body: content, method: 'POST' });

  const body: unknown = await response.json();

  console.log(`${name}: ${response.status} ${JSON.stringify(body)} in ${seconds(started)} s`);

  return body;
}

docker('build', '--tag', IMAGE, '.');

const size = Number(docker('image', 'inspect', '--format', '{{.Size}}', IMAGE));

console.log(`Image: ${Math.round(size / BYTES_PER_MEGABYTE)} MB unpacked`);

const started = performance.now();

docker(
  ...['run', '--detach', '--name', CONTAINER, '--memory', MEMORY, '--cpus', PROCESSORS],
  ...['--publish', `127.0.0.1:${PORT}:8080`, IMAGE],
);

try {
  console.log(`Healthy: ${JSON.stringify(await untilHealthy())} after ${seconds(started)} s`);

  const encoder = new TextEncoder();

  const largest = new Uint8Array(LARGEST_UPLOAD_BYTES);

  largest.set(randomBytes(LARGEST_UPLOAD_BYTES));

  largest.set(encoder.encode(PDF_START));

  const clean = { verdict: 'clean' };

  assert.deepEqual(await verdictOf('Small file', encoder.encode(`${PDF_START}recibo`)), clean);

  assert.deepEqual(await verdictOf('Test virus', encoder.encode(TEST_FILE)), {
    verdict: 'infected',
  });

  assert.deepEqual(await verdictOf('Largest upload', largest), clean);

  assert.deepEqual(await verdictOf('Largest upload again', largest), clean);

  console.log(`Memory: ${docker('stats', '--no-stream', '--format', '{{.MemUsage}}', CONTAINER)}`);
} finally {
  console.log(docker('logs', '--tail', '20', CONTAINER));

  docker('rm', '--force', CONTAINER);
}
