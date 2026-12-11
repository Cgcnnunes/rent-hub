import { describe, expect, it } from 'vitest';

import { formatDate, formatMoney } from './format.ts';

describe('presentation formatting', () => {
  it('formats a date in the chosen pattern', () => {
    const date = new Date('2026-03-05T12:00:00.000Z');

    expect(formatDate(date, { dateFormat: 'DD/MM/YYYY', timeZone: 'Europe/Lisbon' })).toBe(
      '05/03/2026',
    );
    expect(formatDate(date, { dateFormat: 'YYYY-MM-DD', timeZone: 'Europe/Lisbon' })).toBe(
      '2026-03-05',
    );
  });

  it('uses the chosen time zone to decide the calendar day', () => {
    const lateEvening = new Date('2026-06-30T23:30:00.000Z');

    expect(
      formatDate(lateEvening, {
        dateFormat: 'DD/MM/YYYY',
        timeZone: 'Europe/Lisbon',
      }),
    ).toBe('01/07/2026');
    expect(
      formatDate(lateEvening, {
        dateFormat: 'DD/MM/YYYY',
        timeZone: 'Atlantic/Azores',
      }),
    ).toBe('30/06/2026');
  });

  it('formats whole cents as euros for Portugal', () => {
    expect(formatMoney(123_456, 'pt-PT').replace(/\s/g, ' ')).toBe('1234,56 €');
    expect(formatMoney(-50, 'pt-PT').replace(/\s/g, ' ')).toBe('-0,50 €');
  });
});
