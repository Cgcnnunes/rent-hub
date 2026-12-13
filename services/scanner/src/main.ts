import { spawn } from 'node:child_process';
import { createConnection } from 'node:net';
import { setTimeout as wait } from 'node:timers/promises';

import { createClamd } from './clamd.ts';
import { createScannerServer } from './scanner-server.ts';

// Both are set in clamd.conf and the image.
const CLAMD_SOCKET = '/run/scanner/clamd.sock';

const CLAMD_CONFIGURATION = 'clamd.conf';

// A little more than MaxScanTime in clamd.conf, so that clamd gives up first.
const REPLY_TIMEOUT_MILLISECONDS = 70_000;

const POLL_MILLISECONDS = 250;

const DEFAULT_PORT = 8080;

const log = (event: string, fields: Record<string, number | string | null> = {}): void => {
  console.log(JSON.stringify({ event, ...fields }));
};

// The path is the one the ClamAV image installs, and the arguments are fixed.
const daemon = spawn('/usr/sbin/clamd', [`--config-file=${CLAMD_CONFIGURATION}`], {
  stdio: 'inherit',
});

// Without clamd the service can check nothing, so the whole container stops and is replaced.
const stopped = (): void => {
  log('scanner.clamd.stopped');

  process.exit(1);
};

daemon.on('error', stopped);

daemon.on('exit', stopped);

const clamd = createClamd(() => createConnection(CLAMD_SOCKET), REPLY_TIMEOUT_MILLISECONDS);

// clamd opens its socket only after it has loaded the signatures. The server listens after that, so
// the platform sends no file to an instance that cannot check it yet.
while (!(await clamd.ping())) await wait(POLL_MILLISECONDS);

const server = createScannerServer({ clamd, log, now: () => new Date() });

server.listen(Number(process.env.PORT ?? DEFAULT_PORT), () => {
  log('scanner.ready', { seconds: Math.round(process.uptime()) });
});

process.on('SIGTERM', () => {
  daemon.off('exit', stopped);

  server.close(() => {
    daemon.kill();

    process.exit(0);
  });
});
