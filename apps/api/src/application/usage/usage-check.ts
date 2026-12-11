import { MillisecondsPerEnum } from '@rent-hub/contracts';

import { usageWarnings } from '../../domain/index.ts';
import type { UsageWarning } from '../../domain/index.ts';

import type { UsageCheckDependencies } from './ports.ts';
import { usageWarningEmail } from './usage-email.ts';

export const USAGE_CHECKED_EVENT = 'api.usage.checked';

export const USAGE_CHECK_FAILED_EVENT = 'api.usage.failed';

const WARNINGS_FIELD = 'warnings';

const ERROR_FIELD = 'error';

const ISO_DATE_LENGTH = 'YYYY-MM-DD'.length;

/** The UTC date before the given moment, as YYYY-MM-DD: the last day whose allowances are complete. */
export function previousUtcDay(now: Date): string {
  return new Date(now.getTime() - MillisecondsPerEnum.DAY)
    .toISOString()
    .slice(0, ISO_DATE_LENGTH);
}

/**
 * Reads yesterday's usage of the Cloudflare account and emails the owner once when any measure
 * reached the warning share of its free allowance. A failure is logged by its error name and
 * rethrown, so the scheduled run is reported as failed.
 */
export async function checkUsage({
  clock,
  emailSender,
  logger,
  recipient,
  source,
}: UsageCheckDependencies): Promise<UsageWarning[]> {
  const day = previousUtcDay(clock.now());

  try {
    const warnings = usageWarnings(await source.readDay(day));

    if (warnings.length) {
      await emailSender.send(usageWarningEmail(recipient, day, warnings));
    }

    logger.info(USAGE_CHECKED_EVENT, { [WARNINGS_FIELD]: warnings.length });

    return warnings;
  } catch (error) {
    logger.error(USAGE_CHECK_FAILED_EVENT, {
      [ERROR_FIELD]: error instanceof Error ? error.name : typeof error,
    });

    throw error;
  }
}
