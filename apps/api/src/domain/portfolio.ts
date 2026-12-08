import { PROPERTY_TYPES } from '@rent-hub/contracts';
import type { PropertyType } from '@rent-hub/contracts';

const POSTAL_CODE_PATTERN = /^[0-9]{4}-[0-9]{3}$/;

const NIF_PATTERN = /^[0-9]{9}$/;

const PHONE_PATTERN = /^\+?[0-9][0-9 ]{4,18}[0-9]$/;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const NIF_CHECK_MODULUS = 11;

const NIF_FIRST_WEIGHT = 9;

const NIF_PAYLOAD_LENGTH = 8;

const NIF_HIGHEST_CHECK_DIGIT = 9;

export const TENANT_EMAIL_MAXIMUM_LENGTH = 254;

export interface Blocks {
  commitments: boolean;
  documents: boolean;
  history: boolean;
}

export const NO_BLOCKS: Blocks = {
  commitments: false,
  documents: false,
  history: false,
};

export type BlockReason = 'commitments' | 'documents' | 'history';

export function isPostalCode(value: string): boolean {
  return POSTAL_CODE_PATTERN.test(value);
}

export function isPropertyType(value: unknown): value is PropertyType {
  return PROPERTY_TYPES.some((type) => type === value);
}

export function isPhone(value: string): boolean {
  return PHONE_PATTERN.test(value);
}

export function isTenantEmail(value: string): boolean {
  return (
    value.length <= TENANT_EMAIL_MAXIMUM_LENGTH && EMAIL_PATTERN.test(value)
  );
}

export function isNif(value: string): boolean {
  if (!NIF_PATTERN.test(value)) return false;

  const digits = [...value].map(Number);

  const sum = digits
    .slice(0, NIF_PAYLOAD_LENGTH)
    .reduce(
      (total, digit, index) => total + digit * (NIF_FIRST_WEIGHT - index),
      0,
    );

  const remainder = NIF_CHECK_MODULUS - (sum % NIF_CHECK_MODULUS);

  const expected = remainder > NIF_HIGHEST_CHECK_DIGIT ? 0 : remainder;

  return digits[NIF_PAYLOAD_LENGTH] === expected;
}

export function archiveBlock(blocks: Blocks): BlockReason | null {
  return blocks.commitments ? 'commitments' : null;
}

export function deletionBlock(blocks: Blocks): BlockReason | null {
  if (blocks.commitments) return 'commitments';

  if (blocks.history) return 'history';

  return blocks.documents ? 'documents' : null;
}
