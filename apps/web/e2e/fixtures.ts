import { HttpHeaderEnum } from '@rent-hub/contracts';

/** Values the browser tests share. */

/** The notice that reports a failure to the person. */
export const ALERT = '.notice[role=alert]';

/** The moment the mock backends treat as now. */
export const NOW = '2026-12-08T12:00:00.000Z';

/** Browsers send header names in lower case. */
export const IDEMPOTENCY_KEY_HEADER =
  HttpHeaderEnum.IDEMPOTENCY_KEY.toLowerCase();
