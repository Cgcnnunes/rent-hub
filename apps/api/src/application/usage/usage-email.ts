import { LOCALE, MESSAGES } from '@rent-hub/localization';

import { UsageLevelEnum, UsageMeasureEnum, isBilledMeasure } from '../../domain/index.ts';
import type { UsageLevel, UsageMeasure, UsageWarning } from '../../domain/index.ts';
import type { EmailMessage } from '../auth/index.ts';

export const PARAGRAPH_SEPARATOR = '\n\n';

const LINE_SEPARATOR = '\n';

const BYTES_PER_MEGABYTE = 1_000_000;

const MEGABYTE_UNIT = 'MB';

const PERCENT = 100;

const LABELS: Readonly<Record<UsageMeasure, string>> = {
  [UsageMeasureEnum.D1_DATABASE_SIZE]: MESSAGES.usageMeasureD1DatabaseSize,
  [UsageMeasureEnum.D1_ROWS_READ]: MESSAGES.usageMeasureD1RowsRead,
  [UsageMeasureEnum.D1_ROWS_WRITTEN]: MESSAGES.usageMeasureD1RowsWritten,
  [UsageMeasureEnum.FILE_READS]: MESSAGES.usageMeasureFileReads,
  [UsageMeasureEnum.FILE_STORAGE]: MESSAGES.usageMeasureFileStorage,
  [UsageMeasureEnum.FILE_WRITES]: MESSAGES.usageMeasureFileWrites,
  [UsageMeasureEnum.WORKER_REQUESTS]: MESSAGES.usageMeasureWorkerRequests,
};

const LEVELS: Readonly<Record<UsageLevel, string>> = {
  [UsageLevelEnum.CRITICAL]: MESSAGES.usageLevelCritical,
  [UsageLevelEnum.WARNING]: MESSAGES.usageLevelWarning,
};

const SIZE_MEASURES: readonly UsageMeasure[] = [
  UsageMeasureEnum.D1_DATABASE_SIZE,
  UsageMeasureEnum.FILE_STORAGE,
];

const numbers = new Intl.NumberFormat(LOCALE);

function amount(measure: UsageMeasure, value: number): string {
  return SIZE_MEASURES.includes(measure)
    ? `${numbers.format(Math.round(value / BYTES_PER_MEGABYTE))} ${MEGABYTE_UNIT}`
    : numbers.format(value);
}

function line(warning: UsageWarning): string {
  const label =
    warning.subject === null
      ? LABELS[warning.measure]
      : `${LABELS[warning.measure]} ${warning.subject}`;

  const share = Math.floor((warning.used / warning.allowance) * PERCENT);

  return `- ${label}: ${amount(warning.measure, warning.used)} ${MESSAGES.usageOf} ${amount(warning.measure, warning.allowance)} (${share}%), ${LEVELS[warning.level]}`;
}

// What to do depends on whether Cloudflare charges above the allowance or refuses requests.
function advice(warnings: readonly UsageWarning[]): string[] {
  return [
    ...(warnings.some(({ measure }) => !isBilledMeasure(measure))
      ? [MESSAGES.usageEmailAdvice]
      : []),
    ...(warnings.some(({ measure }) => isBilledMeasure(measure))
      ? [MESSAGES.usageEmailFilesAdvice]
      : []),
  ];
}

/** The owner's warning about the measures of one day that came close to their free allowance. */
export function usageWarningEmail(
  to: string,
  day: string,
  warnings: readonly UsageWarning[],
): EmailMessage {
  return {
    subject: MESSAGES.usageEmailSubject,
    text: [
      MESSAGES.usageEmailIntro,
      [day, ...warnings.map(line)].join(LINE_SEPARATOR),
      ...advice(warnings),
    ].join(PARAGRAPH_SEPARATOR),
    to,
  };
}
