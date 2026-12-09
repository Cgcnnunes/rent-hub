import {
  isEmailAddress,
  isNif,
  isPhone,
  isPostalCode,
} from '@rent-hub/contracts';
import { describe, expect, it } from 'vitest';

import {
  NO_BLOCKS,
  archiveBlock,
  deletionBlock,
  isPropertyType,
} from './portfolio.ts';

describe('portfolio rules', () => {
  it('accepts only the Portuguese postal code format', () => {
    expect(isPostalCode('1100-123')).toBe(true);
    expect(isPostalCode('1100123')).toBe(false);
    expect(isPostalCode('110-1234')).toBe(false);
    expect(isPostalCode('1100-12a')).toBe(false);
  });

  it('checks the control digit of a tax number', () => {
    expect(isNif('123456789')).toBe(true);
    expect(isNif('501964843')).toBe(true);
    expect(isNif('123456780')).toBe(false);
    expect(isNif('12345678')).toBe(false);
    expect(isNif('12345678a')).toBe(false);
  });

  it('accepts telephone numbers with digits, spaces, and an optional plus sign', () => {
    expect(isPhone('912345678')).toBe(true);
    expect(isPhone('+351 912 345 678')).toBe(true);
    expect(isPhone('12345')).toBe(false);
    expect(isPhone('91-234-5678')).toBe(false);
  });

  it('accepts a plausible email address of at most 254 characters', () => {
    expect(isEmailAddress('ana@example.test')).toBe(true);
    expect(isEmailAddress('ana@example')).toBe(false);
    expect(isEmailAddress(`${'a'.repeat(250)}@b.pt`)).toBe(false);
  });

  it('knows the property types', () => {
    expect(isPropertyType('apartment')).toBe(true);
    expect(isPropertyType('castle')).toBe(false);
    expect(isPropertyType(null)).toBe(false);
  });

  it('blocks archiving only for commitments', () => {
    expect(archiveBlock(NO_BLOCKS)).toBeNull();
    expect(archiveBlock({ ...NO_BLOCKS, commitments: true })).toBe(
      'commitments',
    );
    expect(
      archiveBlock({ commitments: false, documents: true, history: true }),
    ).toBeNull();
  });

  it('blocks deleting for commitments, then history, then documents', () => {
    expect(deletionBlock(NO_BLOCKS)).toBeNull();
    expect(
      deletionBlock({ commitments: true, documents: true, history: true }),
    ).toBe('commitments');
    expect(
      deletionBlock({ commitments: false, documents: true, history: true }),
    ).toBe('history');
    expect(deletionBlock({ ...NO_BLOCKS, documents: true })).toBe('documents');
  });
});
