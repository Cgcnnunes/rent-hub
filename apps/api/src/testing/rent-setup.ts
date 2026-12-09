import { beforeEach } from 'vitest';

import type { SqlDatabase } from '../infrastructure/sql/index.ts';

import { EXAMPLE_TEST_USERS, createTestUsers } from './account-helpers.ts';
import type { TestUser } from './account-helpers.ts';
import { createHarness, createMemoryDatabase } from './auth-harness.ts';
import type { Harness } from './auth-harness.ts';
import { createContractApi } from './contract-api.ts';
import { TEST_HOUSE, TEST_TENANT } from './fixtures.ts';
import type { ContractApi } from './contract-api.ts';

// What each rent test starts from: three people, a house, a tenant, and a signed contract.
export interface RentSetup {
  anaId: string;
  contractId: string;
  database: SqlDatabase;
  guest: TestUser;
  harness: Harness;
  houseId: string;
  outsider: TestUser;
  owner: TestUser;
}

export interface RentTest {
  api: ContractApi;
  setup(): RentSetup;
}

// Creates a fresh setup before each test, with the contract overrides given.
export function useRentTest(
  contractOverrides: Record<string, unknown> = {},
): RentTest {
  let started: Omit<RentSetup, 'contractId'> | undefined;

  let contractId = '';

  const current = (): Omit<RentSetup, 'contractId'> => {
    if (!started) throw new Error('The rent test has not started');

    return started;
  };

  const api = createContractApi({
    database: () => current().database,
    guest: () => current().guest,
    harness: () => current().harness,
    owner: () => current().owner,
    propertyId: () => current().houseId,
    tenantId: () => current().anaId,
  });

  beforeEach(async () => {
    const database = createMemoryDatabase();

    const harness = createHarness(database);

    const users = await createTestUsers(harness, EXAMPLE_TEST_USERS);

    started = { ...users, anaId: '', database, harness, houseId: '' };
    started.houseId = await api.created('/properties', TEST_HOUSE);
    started.anaId = await api.created('/tenants', TEST_TENANT);
    contractId = await api.contract(contractOverrides);
  });

  return { api, setup: () => ({ ...current(), contractId }) };
}
