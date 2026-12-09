import { describe, expect, it } from 'vitest';
import { MONTHS_PER_YEAR } from '@rent-hub/contracts';

import {
  addDays,
  addMonths,
  businessDate,
  contractStatus,
  effectiveEnd,
  isDate,
  isRenewalPending,
  proposedPeriod,
  renewalState,
  reservedEnd,
} from './contracts.ts';
import type { ContractTerms } from './contracts.ts';

const SIGNED: ContractTerms = {
  currentEndDate: '2026-12-31',
  earlyEndDate: null,
  nonRenewalNoticeDate: null,
  renewalMonths: null,
  startDate: '2026-01-01',
  status: 'signed',
};

describe('contract dates', () => {
  it('accepts only real calendar days written as YYYY-MM-DD', () => {
    expect(isDate('2026-02-28')).toBe(true);
    expect(isDate('2028-02-29')).toBe(true);
    expect(isDate('2026-02-29')).toBe(false);
    expect(isDate('2026-13-01')).toBe(false);
    expect(isDate('2026-1-01')).toBe(false);
    expect(isDate('01/02/2026')).toBe(false);
  });

  it('adds days across months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('adds months and keeps to the last day of a shorter month', () => {
    expect(addMonths('2026-01-15', 1)).toBe('2026-02-15');
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28');
    expect(addMonths('2027-02-28', MONTHS_PER_YEAR)).toBe('2028-02-28');
  });

  it('reads the business day in Lisbon, not in UTC', () => {
    expect(businessDate(new Date('2026-06-30T22:59:00.000Z'))).toBe(
      '2026-06-30',
    );
    expect(businessDate(new Date('2026-06-30T23:00:00.000Z'))).toBe(
      '2026-07-01',
    );
    expect(businessDate(new Date('2026-12-31T23:59:00.000Z'))).toBe(
      '2026-12-31',
    );
  });
});

describe('contract renewal and reserved days', () => {
  it('proposes the next period from the day after the scheduled end', () => {
    expect(proposedPeriod('2026-12-31', MONTHS_PER_YEAR)).toEqual({
      endDate: '2027-12-31',
      startDate: '2027-01-01',
    });
    expect(proposedPeriod('2026-06-14', 1)).toEqual({
      endDate: '2026-07-14',
      startDate: '2026-06-15',
    });
  });

  it('reserves the unresolved renewal until it is resolved', () => {
    const renewing = { ...SIGNED, renewalMonths: MONTHS_PER_YEAR };

    expect(reservedEnd(SIGNED)).toBe('2026-12-31');
    expect(isRenewalPending(renewing)).toBe(true);
    expect(renewalState(renewing)).toBe('upcoming');
    expect(reservedEnd(renewing)).toBe('2027-12-31');
    expect(effectiveEnd(renewing)).toBe('2026-12-31');
  });

  it('stops reserving the renewal after non-renewal or an early end', () => {
    const declined = {
      ...SIGNED,
      nonRenewalNoticeDate: '2026-09-01',
      renewalMonths: MONTHS_PER_YEAR,
    };

    const endedEarly = {
      ...SIGNED,
      earlyEndDate: '2026-06-30',
      renewalMonths: MONTHS_PER_YEAR,
    };

    expect(renewalState(declined)).toBe('non_renewal_recorded');
    expect(reservedEnd(declined)).toBe('2026-12-31');
    expect(renewalState(endedEarly)).toBe('none');
    expect(reservedEnd(endedEarly)).toBe('2026-06-30');
  });

  it('computes what a draft would reserve once signed', () => {
    const draft: ContractTerms = {
      ...SIGNED,
      renewalMonths: MONTHS_PER_YEAR,
      status: 'draft',
    };

    expect(isRenewalPending(draft)).toBe(false);
    expect(reservedEnd(draft)).toBe('2027-12-31');
  });
});

describe('contract status', () => {
  it('keeps draft and cancelled as stored', () => {
    expect(contractStatus({ ...SIGNED, status: 'draft' }, '2030-01-01')).toBe(
      'draft',
    );
    expect(
      contractStatus({ ...SIGNED, status: 'cancelled' }, '2030-01-01'),
    ).toBe('cancelled');
  });

  it('shows a signed contract as ended only after its last day', () => {
    expect(contractStatus(SIGNED, '2025-06-01')).toBe('signed');
    expect(contractStatus(SIGNED, '2026-12-31')).toBe('signed');
    expect(contractStatus(SIGNED, '2027-01-01')).toBe('ended');
  });

  it('shows an early end only after the recorded day', () => {
    const endedEarly = { ...SIGNED, earlyEndDate: '2026-06-30' };

    expect(contractStatus(endedEarly, '2026-06-30')).toBe('signed');
    expect(contractStatus(endedEarly, '2026-07-01')).toBe('ended_early');
  });
});
