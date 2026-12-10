import { HttpMethodEnum, HttpStatusEnum } from '@rent-hub/contracts';

import { createAccountApi, expectStatus } from './account-api.ts';
import type { AccountApi, AccountApiContext } from './account-api.ts';
import type { TestUser } from './account-helpers.ts';

const CONTRACT_DEFAULTS = {
  endDate: '2026-12-31',
  startDate: '2026-01-01',
};

interface ContractJson<Data> {
  data: Data;
  error: { code: string };
}

// The values the contract tests reassign before each test.
export interface ContractApiContext extends AccountApiContext {
  propertyId: () => string;
  tenantId: () => string;
}

// Requests about contracts and their rent, shared by the API tests.
export interface ContractApi extends Omit<
  AccountApi,
  'code' | 'created' | 'data' | 'get'
> {
  code(response: Response | Promise<Response>): Promise<string>;
  contract(
    overrides?: Record<string, unknown>,
    sign?: boolean,
  ): Promise<string>;
  created(suffix: string, body: unknown): Promise<string>;
  data<Data>(response: Response | Promise<Response>): Promise<Data>;
  // Adds an expected-rent entry to the contract and returns its id.
  expectedRent(
    contractId: string,
    body: { periodStart: string } & Record<string, unknown>,
  ): Promise<string>;
  get(suffix: string, user?: TestUser): Promise<Response>;
  join(access: Record<string, string>): Promise<void>;
  status(response: Promise<Response>): Promise<number>;
}

export function createContractApi(context: ContractApiContext): ContractApi {
  const { harness, owner } = context;

  const accounts = createAccountApi(context);

  const api: ContractApi = {
    ...accounts,

    async code(response) {
      const json: ContractJson<unknown> = await (await response).json();

      return json.error.code;
    },

    async contract(overrides = {}, sign = true) {
      const id = await api.created('/contracts', {
        ...CONTRACT_DEFAULTS,
        propertyId: context.propertyId(),
        tenantIds: [context.tenantId()],
        ...overrides,
      });

      if (sign) {
        const signed = await api.send(
          HttpMethodEnum.POST,
          `/contracts/${id}/sign`,
          {},
        );

        expectStatus(signed, HttpStatusEnum.OK);
      }

      return id;
    },

    async created(suffix, body) {
      const response = await api.send(HttpMethodEnum.POST, suffix, body);

      expectStatus(response, HttpStatusEnum.CREATED);

      return (await api.data<{ id: string }>(response)).id;
    },

    async data<Data>(response: Response | Promise<Response>) {
      const json: ContractJson<Data> = await (await response).json();

      return json.data;
    },

    async expectedRent(contractId, body) {
      const response = await api.send(
        HttpMethodEnum.POST,
        `/contracts/${contractId}/expected-rents`,
        body,
      );

      expectStatus(response, HttpStatusEnum.CREATED);

      const ledger = await api.data<{
        expectedRents: { id: string; periodStart: string }[];
      }>(response);

      const entry = ledger.expectedRents.find(
        (candidate) => candidate.periodStart === body.periodStart,
      );

      if (!entry) throw new Error('Expected the new entry');

      return entry.id;
    },

    get(suffix, user = owner()) {
      return harness().get(accounts.path(suffix), user.cookie);
    },

    async status(response) {
      return (await response).status;
    },
  };

  return api;
}
