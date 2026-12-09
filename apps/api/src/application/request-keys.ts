import { MillisecondsPerEnum } from '@rent-hub/contracts';

const REQUEST_KEY_RETENTION_HOURS = 24;

/** How long a request key keeps a repeated request from recording money again. */
export const REQUEST_KEY_RETENTION_MILLISECONDS =
  REQUEST_KEY_RETENTION_HOURS * MillisecondsPerEnum.HOUR;
