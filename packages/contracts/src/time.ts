export const MONTHS_PER_YEAR = 12;

/** Length of a calendar date written as YYYY-MM-DD. */
export const DATE_LENGTH = 10;

const SECONDS_PER_MINUTE = 60;

const MINUTES_PER_HOUR = 60;

const HOURS_PER_DAY = 24;

const MILLISECONDS_PER_SECOND = 1000;

/** Seconds in one unit of time, for durations kept in seconds. */
export const SecondsPerEnum = {
  MINUTE: SECONDS_PER_MINUTE,
  HOUR: SECONDS_PER_MINUTE * MINUTES_PER_HOUR,
  DAY: SECONDS_PER_MINUTE * MINUTES_PER_HOUR * HOURS_PER_DAY,
} as const;

export type SecondsPer = (typeof SecondsPerEnum)[keyof typeof SecondsPerEnum];

/** Milliseconds in one unit of time, for JavaScript timestamps. */
export const MillisecondsPerEnum = {
  SECOND: MILLISECONDS_PER_SECOND,
  MINUTE: MILLISECONDS_PER_SECOND * SecondsPerEnum.MINUTE,
  HOUR: MILLISECONDS_PER_SECOND * SecondsPerEnum.HOUR,
  DAY: MILLISECONDS_PER_SECOND * SecondsPerEnum.DAY,
} as const;

export type MillisecondsPer =
  (typeof MillisecondsPerEnum)[keyof typeof MillisecondsPerEnum];
