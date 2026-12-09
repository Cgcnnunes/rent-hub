import { MAINTENANCE_ESTIMATE_MAXIMUM } from '@rent-hub/contracts';
import type { MaintenanceStatus } from '@rent-hub/contracts';
import { describe, expect, it } from 'vitest';

import {
  canChangeStatus,
  isMaintenanceEstimate,
  isMaintenanceStatus,
  timingProblems,
} from './maintenance.ts';
import type { MaintenanceTiming } from './maintenance.ts';

const REPORTED = '2026-03-10';

const OPEN: MaintenanceTiming = {
  completedDate: null,
  plannedDate: null,
  reportedDate: REPORTED,
  status: 'open',
};

describe('maintenance statuses', () => {
  it('knows the four statuses and nothing else', () => {
    for (const status of ['open', 'in_progress', 'completed', 'cancelled']) {
      expect(isMaintenanceStatus(status)).toBe(true);
    }

    expect(isMaintenanceStatus('done')).toBe(false);
    expect(isMaintenanceStatus(null)).toBe(false);
  });

  it('allows exactly the simple changes', () => {
    const allowed: [MaintenanceStatus, MaintenanceStatus[]][] = [
      ['open', ['open', 'in_progress', 'completed', 'cancelled']],
      ['in_progress', ['open', 'in_progress', 'completed', 'cancelled']],
      ['completed', ['open', 'completed']],
      ['cancelled', ['open', 'cancelled']],
    ];

    for (const [from, targets] of allowed) {
      for (const to of [
        'open',
        'in_progress',
        'completed',
        'cancelled',
      ] as const) {
        expect([from, to, canChangeStatus(from, to)]).toEqual([
          from,
          to,
          targets.includes(to),
        ]);
      }
    }
  });
});

describe('maintenance estimates', () => {
  it('accepts whole cents from one to the maximum', () => {
    expect(isMaintenanceEstimate(1)).toBe(true);
    expect(isMaintenanceEstimate(MAINTENANCE_ESTIMATE_MAXIMUM)).toBe(true);
    expect(isMaintenanceEstimate(0)).toBe(false);
    expect(isMaintenanceEstimate(-5)).toBe(false);
    expect(isMaintenanceEstimate(10.5)).toBe(false);
    expect(isMaintenanceEstimate(MAINTENANCE_ESTIMATE_MAXIMUM + 1)).toBe(false);
  });
});

describe('maintenance dates', () => {
  it('accepts a record without optional dates', () => {
    expect(timingProblems(OPEN)).toEqual([]);
  });

  it('accepts a planned and a completion date on the reported date', () => {
    expect(
      timingProblems({
        completedDate: REPORTED,
        plannedDate: REPORTED,
        reportedDate: REPORTED,
        status: 'completed',
      }),
    ).toEqual([]);
  });

  it('refuses a planned date before the reported date', () => {
    expect(timingProblems({ ...OPEN, plannedDate: '2026-03-09' })).toEqual([
      { field: 'plannedDate', kind: 'invalid' },
    ]);
  });

  it('needs a completion date exactly while completed', () => {
    expect(timingProblems({ ...OPEN, status: 'completed' })).toEqual([
      { field: 'completedDate', kind: 'missing' },
    ]);

    for (const status of ['open', 'in_progress', 'cancelled'] as const) {
      expect(
        timingProblems({ ...OPEN, completedDate: '2026-03-12', status }),
      ).toEqual([{ field: 'completedDate', kind: 'invalid' }]);
    }
  });

  it('refuses a completion date before the reported date', () => {
    expect(
      timingProblems({
        ...OPEN,
        completedDate: '2026-03-09',
        status: 'completed',
      }),
    ).toEqual([{ field: 'completedDate', kind: 'invalid' }]);
  });
});
