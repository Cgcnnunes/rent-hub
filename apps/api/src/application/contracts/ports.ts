import type {
  ContractConflict,
  ContractPeriod,
  PetAnswer,
  RentFrequency,
} from '@rent-hub/contracts';

import type { ContractTerms } from '../../domain/contracts.ts';
import type { Blocks } from '../../domain/portfolio.ts';
import type { ActivityRecord } from '../activity.ts';
import type { Deletion } from '../lifecycle/lifecycle-service.ts';

export interface SignerRecord {
  name: string;
  tenantId: string;
}

export interface ContractRecord extends ContractTerms {
  accountId: string;
  cancelledAt: string | null;
  children: number | null;
  createdAt: string;
  depositAmount: number | null;
  endDate: string;
  id: string;
  nonRenewalEndDate: string | null;
  noticeDeadline: string | null;
  otherAdults: number | null;
  periods: ContractPeriod[];
  pets: PetAnswer;
  propertyId: string;
  propertyName: string;
  rentAmount: number | null;
  rentFrequency: RentFrequency | null;
  // The last day the contract keeps its space from others; see reservedEnd.
  reservedEndDate: string;
  roomId: string | null;
  roomName: string | null;
  signedAt: string | null;
  signers: SignerRecord[];
  updatedAt: string;
  version: number;
}

/**
 * One change to a stored contract. It is applied only when the contract still
 * has the expected version, so two members acting at once cannot both succeed.
 */
export interface ContractChange {
  activity: ActivityRecord;
  addPeriod: ContractPeriod | null;
  // Refuse when another signed contract holds the same space on the reserved days.
  checkConflict: boolean;
  expectedVersion: number;
  record: ContractRecord;
  removePeriod: number | null;
  replaceSigners: boolean;
  // Refuse when the property, the room, or a signer is archived or deleted.
  requireActiveParties: boolean;
  // Refuse while the contract has rent records, including deleted ones that can be restored.
  requireNoPayments: boolean;
}

export interface ContractRepository {
  conflicts(record: ContractRecord): Promise<ContractConflict[]>;

  find(accountId: string, id: string): Promise<ContractRecord | null>;

  hasActiveParties(record: ContractRecord): Promise<boolean>;

  hasPayments(accountId: string, id: string): Promise<boolean>;

  insert(record: ContractRecord, activity: ActivityRecord): Promise<boolean>;

  list(accountId: string, propertyId: string | null): Promise<ContractRecord[]>;

  propertyBlocks(
    accountId: string,
    propertyId: string,
    today: string,
  ): Promise<Blocks>;

  roomBlocks(accountId: string, roomId: string, today: string): Promise<Blocks>;

  save(change: ContractChange): Promise<boolean>;

  signs(
    accountId: string,
    propertyId: string,
    tenantId: string,
  ): Promise<boolean>;

  softDelete(deletion: Deletion, expectedVersion: number): Promise<boolean>;

  tenantBlocks(accountId: string, tenantId: string): Promise<Blocks>;
}
