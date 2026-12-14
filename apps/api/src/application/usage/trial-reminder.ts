import { DateFormatEnum } from '@rent-hub/contracts';
import { MESSAGES, formatDate } from '@rent-hub/localization';

import { SCANNER_TRIAL_END, businessDate, isTrialReminderDay } from '../../domain/index.ts';

import type { UsageCheckDependencies } from './ports.ts';
import { PARAGRAPH_SEPARATOR } from './usage-email.ts';

const UTC = 'UTC';

/** Emails the owner on a few days before Google's free trial ends, and does nothing on any other. */
export async function remindOfTrialEnd({
  clock,
  emailSender,
  recipient,
}: Pick<UsageCheckDependencies, 'clock' | 'emailSender' | 'recipient'>): Promise<void> {
  if (!isTrialReminderDay(businessDate(clock.now()))) return;

  const end = formatDate(new Date(SCANNER_TRIAL_END), {
    dateFormat: DateFormatEnum.DD_MM_YYYY,
    timeZone: UTC,
  });

  await emailSender.send({
    subject: MESSAGES.trialEmailSubject,
    text: [`${MESSAGES.trialEmailIntro} ${end}.`, MESSAGES.trialEmailAdvice].join(
      PARAGRAPH_SEPARATOR,
    ),
    to: recipient,
  });
}
