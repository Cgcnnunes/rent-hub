import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';

import { VerdictEnum } from './clamd.ts';
import type { Clamd } from './clamd.ts';

export const ScannerPathEnum = {
  HEALTH: '/health',
  SCAN: '/scan',
} as const;

/* eslint-disable @typescript-eslint/no-magic-numbers -- Each member names its number. */
const StatusEnum = {
  OK: 200,
  NOT_FOUND: 404,
  PAYLOAD_TOO_LARGE: 413,
  UNPROCESSABLE: 422,
  SERVICE_UNAVAILABLE: 503,
} as const;
/* eslint-enable @typescript-eslint/no-magic-numbers */

type Status = (typeof StatusEnum)[keyof typeof StatusEnum];

const ErrorEnum = {
  EMPTY: 'EMPTY',
  INCOMPLETE: 'INCOMPLETE',
  NOT_FOUND: 'NOT_FOUND',
  SIGNATURES_OUTDATED: 'SIGNATURES_OUTDATED',
  TOO_LARGE: 'TOO_LARGE',
  UNAVAILABLE: 'UNAVAILABLE',
} as const;

// The same as StreamMaxLength in clamd.conf.
export const MAXIMUM_FILE_BYTES = 26_214_400;

const MILLISECONDS_PER_DAY = 86_400_000;

// The image is rebuilt with new signatures; older ones than this mean that the rebuilding stopped.
const MAXIMUM_SIGNATURES_AGE_DAYS = 14;

const JSON_HEADERS = { 'cache-control': 'no-store', 'content-type': 'application/json' };

const SCANNED_EVENT = 'scanner.scanned';

const FAILED_EVENT = 'scanner.failed';

export interface ScannerDependencies {
  clamd: Clamd;
  // One line for each scan; it never holds the content or anything the sender said about it.
  log(event: string, fields: Record<string, number | string | null>): void;
  now(): Date;
}

function answer(response: ServerResponse, status: Status, body: object): void {
  response.writeHead(status, JSON_HEADERS).end(JSON.stringify(body));
}

// The whole body, or null when it is larger than a file may be.
async function readBody(request: IncomingMessage): Promise<Uint8Array | null> {
  const chunks: Buffer[] = [];

  let size = 0;

  for await (const chunk of request) {
    const bytes = Buffer.from(chunk);

    size += bytes.byteLength;

    if (size > MAXIMUM_FILE_BYTES) return null;

    chunks.push(bytes);
  }

  return Buffer.concat(chunks);
}

/**
 * Answers whether a file is clean. Only a complete check with recent signatures gives a verdict;
 * everything else is an error, so a caller can never take an unchecked file for a clean one.
 */
export function createScannerServer({ clamd, log, now }: ScannerDependencies): Server {
  async function outdated(): Promise<boolean> {
    const age = now().getTime() - (await clamd.signaturesDate()).getTime();

    return age > MAXIMUM_SIGNATURES_AGE_DAYS * MILLISECONDS_PER_DAY;
  }

  async function health(response: ServerResponse): Promise<void> {
    const signatures = (await clamd.signaturesDate()).toISOString();

    if (await outdated()) {
      answer(response, StatusEnum.SERVICE_UNAVAILABLE, {
        error: ErrorEnum.SIGNATURES_OUTDATED,
        signatures,
      });
    } else {
      answer(response, StatusEnum.OK, { signatures });
    }
  }

  async function scan(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const content = await readBody(request);

    if (content === null) {
      // The rest of the body is not read, so the connection cannot be used again.
      response.setHeader('connection', 'close');

      answer(response, StatusEnum.PAYLOAD_TOO_LARGE, { error: ErrorEnum.TOO_LARGE });

      return;
    }

    if (content.byteLength === 0) {
      answer(response, StatusEnum.UNPROCESSABLE, { error: ErrorEnum.EMPTY });

      return;
    }

    if (await outdated()) {
      answer(response, StatusEnum.SERVICE_UNAVAILABLE, { error: ErrorEnum.SIGNATURES_OUTDATED });

      return;
    }

    const started = now().getTime();

    const { signature, verdict } = await clamd.scan(content);

    log(SCANNED_EVENT, {
      bytes: content.byteLength,
      milliseconds: now().getTime() - started,
      signature,
      verdict,
    });

    if (verdict === VerdictEnum.INCOMPLETE) {
      answer(response, StatusEnum.UNPROCESSABLE, { error: ErrorEnum.INCOMPLETE });
    } else {
      answer(response, StatusEnum.OK, { verdict });
    }
  }

  async function route(request: IncomingMessage, response: ServerResponse): Promise<void> {
    if (request.method === 'GET' && request.url === ScannerPathEnum.HEALTH) {
      await health(response);
    } else if (request.method === 'POST' && request.url === ScannerPathEnum.SCAN) {
      await scan(request, response);
    } else {
      answer(response, StatusEnum.NOT_FOUND, { error: ErrorEnum.NOT_FOUND });
    }
  }

  return createServer((request, response) => {
    route(request, response).catch((error: unknown) => {
      log(FAILED_EVENT, { error: error instanceof Error ? error.message : typeof error });

      if (response.headersSent) response.destroy();
      else answer(response, StatusEnum.SERVICE_UNAVAILABLE, { error: ErrorEnum.UNAVAILABLE });
    });
  });
}
