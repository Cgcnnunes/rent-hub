import { DatabaseSync } from 'node:sqlite';

import { IDEMPOTENCY_KEY_HEADER } from '@rent-hub/contracts';

import type { EmailMessage } from '../application/auth/ports.ts';
import type { FileStorage } from '../application/file-storage.ts';
import type { PurgeSummary } from '../application/lifecycle/lifecycle-service.ts';
import type { Logger } from '../application/logger.ts';
import type { MalwareScanner } from '../application/malware-scanner.ts';
import type { PortfolioGuards } from '../application/portfolio/ports.ts';
import { createApplication } from '../create-api.ts';
import type { RequestHandler } from '../handler.ts';
import { createSqliteDatabase } from '../infrastructure/sql/sqlite-database.ts';
import type { SqlDatabase } from '../infrastructure/sql/sql-database.ts';
import type { SqlResourceLifecycle } from '../infrastructure/sql/sql-lifecycle-repository.ts';
import {
  applyMigrations,
  loadMigrations,
} from '../infrastructure/sqlite/migrations.ts';

export const TEST_APP_ORIGIN = 'https://app.rent-hub.test';

export const TEST_BASE_URL = 'http://localhost/api/v1';

const TEST_IDENTIFIER_KEY = 'test-identifier-hashing-key';

const TEST_ITERATIONS = 1000;

const TEST_START = '2026-03-01T10:00:00.000Z';

const DEFAULT_CLIENT_ADDRESS = '203.0.113.10';

const MILLISECONDS_PER_SECOND = 1000;

const TOKEN_PATTERN = /#token=([A-Za-z0-9_-]+)/;

const JSON_MEDIA_TYPE = 'application/json';

const POST_METHOD = 'POST';

export interface PostOptions {
  clientAddress?: string;
  contentType?: string | null;
  cookie?: string;
  idempotencyKey?: string;
  origin?: string | null;
  rawBody?: string;
}

export interface HarnessExtras {
  fileStorage?: FileStorage;
  logger?: Logger;
  malwareScanner?: MalwareScanner;
  portfolioGuards?: PortfolioGuards;
  resources?: SqlResourceLifecycle[];
}

const NO_FILE_STORAGE: FileStorage = {
  delete: () => Promise.resolve(),
  get: () => Promise.resolve(null),
  put: () => Promise.resolve(),
};

export interface Harness {
  advance(seconds: number): void;

  emails: EmailMessage[];

  get(path: string, cookie?: string): Promise<Response>;

  handler: RequestHandler;

  lastToken(): string;

  now(): Date;

  post(path: string, body: unknown, options?: PostOptions): Promise<Response>;

  purgeExpired(): Promise<PurgeSummary>;

  send(
    method: string,
    path: string,
    body?: unknown,
    options?: PostOptions,
  ): Promise<Response>;
}

export function createMemoryDatabase(): SqlDatabase {
  const database = new DatabaseSync(':memory:');

  applyMigrations(database, loadMigrations());

  return createSqliteDatabase(database);
}

export function createHarness(
  database: SqlDatabase,
  passwordIterations: number = TEST_ITERATIONS,
  extras: HarnessExtras = {},
): Harness {
  let now = new Date(TEST_START);

  const emails: EmailMessage[] = [];

  const application = createApplication({
    appOrigin: TEST_APP_ORIGIN,
    clock: { now: () => now },
    database,
    emailSender: {
      send(message) {
        emails.push(message);

        return Promise.resolve();
      },
    },
    fileStorage: extras.fileStorage ?? NO_FILE_STORAGE,
    identifierKey: TEST_IDENTIFIER_KEY,
    logger: extras.logger ?? { error() {}, info() {} },
    malwareScanner: extras.malwareScanner,
    passwordIterations,
    portfolioGuards: extras.portfolioGuards,
    resources: extras.resources,
  });

  const { handler } = application;

  function send(
    method: string,
    path: string,
    body?: unknown,
    options: PostOptions = {},
  ): Promise<Response> {
    const headers = new Headers();

    const origin =
      options.origin === undefined ? TEST_APP_ORIGIN : options.origin;

    const contentType =
      options.contentType === undefined ? JSON_MEDIA_TYPE : options.contentType;

    const text = options.rawBody ?? JSON.stringify(body);

    if (origin !== null) headers.set('origin', origin);

    if (contentType !== null && text !== undefined) {
      headers.set('content-type', contentType);
    }

    if (options.cookie) headers.set('cookie', options.cookie);

    if (options.idempotencyKey !== undefined) {
      headers.set(IDEMPOTENCY_KEY_HEADER, options.idempotencyKey);
    }

    return handler(
      new Request(`${TEST_BASE_URL}${path}`, { body: text, headers, method }),
      { clientAddress: options.clientAddress ?? DEFAULT_CLIENT_ADDRESS },
    );
  }

  return {
    advance(seconds) {
      now = new Date(now.getTime() + seconds * MILLISECONDS_PER_SECOND);
    },

    emails,

    get(path, cookie) {
      const headers = new Headers();

      if (cookie) headers.set('cookie', cookie);

      return handler(new Request(`${TEST_BASE_URL}${path}`, { headers }), {
        clientAddress: DEFAULT_CLIENT_ADDRESS,
      });
    },

    handler,

    lastToken() {
      const match = TOKEN_PATTERN.exec(emails[emails.length - 1]?.text ?? '');

      if (!match) throw new Error('The last email has no challenge link');

      return match[1];
    },

    now: () => now,

    post(path, body, options) {
      return send(POST_METHOD, path, body, options);
    },

    purgeExpired: () => application.purgeExpired(),

    send,
  };
}

export function sessionCookieFrom(response: Response): string {
  const [cookie] = response.headers.getSetCookie();

  if (!cookie) throw new Error('The response set no cookie');

  return cookie.split(';')[0];
}
