/** The only currency the product handles. */
export const CURRENCY = 'EUR';

/** Money is kept in cents, the smallest unit of the currency. */
export const CENTS_PER_UNIT = 100;

/** A locale whose date format is YYYY-MM-DD, used to read the parts of a date. */
export const ISO_DATE_LOCALE = 'en-CA';

/** Joins the parts of a label, such as "Property · Room". */
export const LABEL_SEPARATOR = ' · ';

export const TimeZoneEnum = {
  /** Business days, such as "today" for a contract, follow the calendar of mainland Portugal. */
  BUSINESS: 'Europe/Lisbon',
  /** Calendar dates are kept as midnight UTC, so they are formatted in UTC. */
  UTC: 'UTC',
} as const;

export type TimeZone = (typeof TimeZoneEnum)[keyof typeof TimeZoneEnum];
