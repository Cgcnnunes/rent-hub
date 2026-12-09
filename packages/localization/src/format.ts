import { CURRENCY, ISO_DATE_LOCALE } from '@rent-hub/contracts';

export interface DateFormatting {
  dateFormat: string;
  timeZone: string;
}

const DAY_TOKEN = 'DD';

const MONTH_TOKEN = 'MM';

const YEAR_TOKEN = 'YYYY';

const CENTS_PER_UNIT = 100;

function part(
  parts: Intl.DateTimeFormatPart[],
  type: Intl.DateTimeFormatPartTypes,
): string {
  return parts.find((candidate) => candidate.type === type)?.value ?? '';
}

export function formatDate(value: Date, formatting: DateFormatting): string {
  const parts = new Intl.DateTimeFormat(ISO_DATE_LOCALE, {
    day: '2-digit',
    month: '2-digit',
    timeZone: formatting.timeZone,
    year: 'numeric',
  }).formatToParts(value);

  return formatting.dateFormat
    .replace(YEAR_TOKEN, part(parts, 'year'))
    .replace(MONTH_TOKEN, part(parts, 'month'))
    .replace(DAY_TOKEN, part(parts, 'day'));
}

export function formatMoney(amountInCents: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    currency: CURRENCY,
    style: 'currency',
  }).format(amountInCents / CENTS_PER_UNIT);
}
