import { LABEL_SEPARATOR } from '@rent-hub/contracts';

/** Separators used to join text on the website. */
export const SeparatorEnum = {
  /** Joins the parts of a cache or list key. */
  KEY: ':',
  /** Joins the parts of a label, such as "Property · Room". */
  LABEL: LABEL_SEPARATOR,
  /** Joins the items of a list written as a sentence. */
  LIST: ', ',
} as const;

export type Separator = (typeof SeparatorEnum)[keyof typeof SeparatorEnum];

/** The marks people may type between the whole and decimal parts of a number. */
export const DecimalMarkEnum = {
  COMMA: ',',
  POINT: '.',
} as const;

export type DecimalMark =
  (typeof DecimalMarkEnum)[keyof typeof DecimalMarkEnum];

/** Turns a calendar date into midday UTC, so no time zone moves it to another day. */
export const MIDDAY_SUFFIX = 'T12:00:00Z';

/** The value of a filter option that does not filter. */
export const EVERYTHING = '';

const SINGULAR_COUNT = 1;

/** Tells whether a count takes the singular form of a message. */
export function isSingular(count: number): boolean {
  return count === SINGULAR_COUNT;
}

/** Actions a person must confirm before they run. */
export const DangerousActionEnum = {
  ARCHIVE: 'archive',
  CANCEL: 'cancel',
  DELETE: 'delete',
} as const;

export type DangerousAction =
  (typeof DangerousActionEnum)[keyof typeof DangerousActionEnum];
