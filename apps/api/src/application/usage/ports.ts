import type { UsageReading } from '../../domain/index.ts';
import type { Clock, EmailSender } from '../auth/index.ts';
import type { Logger } from '../index.ts';

/** Reads the Cloudflare account's usage of one whole UTC day. */
export interface UsageSource {
  readDay(day: string): Promise<UsageReading[]>;
}

export interface UsageCheckDependencies {
  clock: Clock;
  emailSender: EmailSender;
  logger: Logger;
  /** The owner's address; it must be verified in the account to receive Cloudflare email. */
  recipient: string;
  source: UsageSource;
}
