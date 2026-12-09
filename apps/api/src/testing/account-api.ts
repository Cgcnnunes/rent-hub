import {
  HttpHeaderEnum,
  HttpMethodEnum,
  HttpStatusEnum,
  MediaTypeEnum,
} from '@rent-hub/contracts';

import type { PurgeSummary } from '../application/lifecycle/index.ts';
import type { SqlDatabase } from '../infrastructure/sql/index.ts';

import { acceptInvitation, signIn } from './account-helpers.ts';
import type { TestUser } from './account-helpers.ts';
import type { Harness } from './auth-harness.ts';
import {
  CLIENT_ADDRESS,
  RECOVERY_SECONDS,
  TEST_APP_ORIGIN,
  TEST_BASE_URL,
} from './fixtures.ts';

export type ResponseData = Record<string, unknown> & { id: string };

interface ResponseJson {
  data: ResponseData;
  error: { code: string; details?: { fields: unknown[] } };
}

// The values a test file reassigns before each test, read when a request is sent.
export interface AccountApiContext {
  database?: () => SqlDatabase;
  guest?: () => TestUser;
  harness: () => Harness;
  owner: () => TestUser;
}

// Requests to the owner's account, shared by the API tests.
export interface AccountApi {
  // The activity entries about one kind of resource, newest first.
  activity(resourceType: string): Promise<Record<string, unknown>[]>;
  code(response: Response | Promise<Response>): Promise<string>;
  created(
    suffix: string,
    body: unknown,
    user?: TestUser,
    account?: TestUser,
  ): Promise<ResponseData>;
  data(response: Response | Promise<Response>): Promise<ResponseData>;
  fields(response: Response): Promise<unknown[] | undefined>;
  get(suffix: string, user?: TestUser): Promise<Response>;
  join(access: Record<string, string>): Promise<void>;
  later(seconds: number): Promise<void>;
  path(suffix: string, account?: TestUser): string;
  // Sessions end while the clock moves, so the owner signs in again afterwards.
  purgeAfterRecovery(): Promise<PurgeSummary>;
  remove(suffix: string, user?: TestUser): Promise<number>;
  restore(resourceType: string, id: string, user?: TestUser): Promise<Response>;
  rows(sql: string): Promise<Record<string, unknown>[]>;
  // Uploads a small PDF to the record.
  uploadPdf(
    record: { recordId: string; recordType: string },
    file: { content: string; name: string },
    user?: TestUser,
  ): Promise<Response>;
  send(
    method: string,
    suffix: string,
    body?: unknown,
    user?: TestUser,
    idempotencyKey?: string,
    account?: TestUser,
  ): Promise<Response>;
}

export function expectStatus(response: Response, status: number): void {
  if (response.status !== status) {
    throw new Error(`Expected status ${status}, received ${response.status}`);
  }
}

function required<Value>(read: (() => Value) | undefined, name: string): Value {
  if (!read) throw new Error(`The test context has no ${name}`);

  return read();
}

export function createAccountApi(context: AccountApiContext): AccountApi {
  const { harness, owner } = context;

  const api: AccountApi = {
    async activity(resourceType) {
      const json: { data: Record<string, unknown>[] } = await (
        await api.get('/activity')
      ).json();

      return json.data.filter((entry) => entry.resourceType === resourceType);
    },

    async code(response) {
      const json: ResponseJson = await (await response).json();

      return json.error.code;
    },

    async created(suffix, body, user = owner(), account = owner()) {
      const response = await api.send(
        HttpMethodEnum.POST,
        suffix,
        body,
        user,
        undefined,
        account,
      );

      expectStatus(response, HttpStatusEnum.CREATED);

      return api.data(response);
    },

    async data(response) {
      const json: ResponseJson = await (await response).json();

      return json.data;
    },

    async fields(response) {
      const json: ResponseJson = await response.json();

      expectStatus(response, HttpStatusEnum.UNPROCESSABLE);

      return json.error.details?.fields;
    },

    get(suffix, user = owner()) {
      return harness().get(api.path(suffix), user.cookie);
    },

    async join(access) {
      const guest = required(context.guest, 'guest');

      await harness().post(
        api.path('/invitations'),
        { access, email: guest.email },
        { cookie: owner().cookie },
      );

      const accepted = await acceptInvitation(harness(), guest);

      expectStatus(accepted, HttpStatusEnum.OK);
    },

    async later(seconds) {
      harness().advance(seconds);

      owner().cookie = await signIn(harness(), owner());
    },

    path(suffix, account = owner()) {
      return `/accounts/${account.accountId}${suffix}`;
    },

    async purgeAfterRecovery() {
      await api.later(RECOVERY_SECONDS);

      return harness().purgeExpired();
    },

    async remove(suffix, user = owner()) {
      return (await api.send(HttpMethodEnum.DELETE, suffix, undefined, user))
        .status;
    },

    restore(resourceType, id, user = owner()) {
      return api.send(
        HttpMethodEnum.POST,
        `/deleted-items/${resourceType}/${id}/restore`,
        undefined,
        user,
      );
    },

    rows(sql) {
      return required(context.database, 'database').query({ sql, values: [] });
    },

    uploadPdf(record, file, user = owner()) {
      const query = new URLSearchParams(record);

      return harness().handler(
        new Request(
          `${TEST_BASE_URL}${api.path('/documents')}?${query.toString()}`,
          {
            body: new TextEncoder().encode(file.content),
            headers: {
              [HttpHeaderEnum.CONTENT_TYPE]: MediaTypeEnum.PDF,
              [HttpHeaderEnum.DOCUMENT_NAME]: encodeURIComponent(file.name),
              cookie: user.cookie,
              origin: TEST_APP_ORIGIN,
            },
            method: HttpMethodEnum.POST,
          },
        ),
        { clientAddress: CLIENT_ADDRESS },
      );
    },

    send(
      method,
      suffix,
      body,
      user = owner(),
      idempotencyKey,
      account = owner(),
    ) {
      return harness().send(method, api.path(suffix, account), body, {
        cookie: user.cookie,
        idempotencyKey,
      });
    },
  };

  return api;
}
