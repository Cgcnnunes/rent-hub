import {
  DATE_FORMATS,
  DEFAULT_PREFERENCES,
  LOCALES,
  THEMES,
} from '@rent-hub/contracts';
import type {
  DateFormat,
  Locale,
  Preferences,
  Theme,
} from '@rent-hub/contracts';

const TIME_ZONE_MAXIMUM_LENGTH = 64;

const VALIDATION_LOCALE = 'en';

export function isTheme(value: unknown): value is Theme {
  return THEMES.some((theme) => theme === value);
}

export function isLocale(value: unknown): value is Locale {
  return LOCALES.some((locale) => locale === value);
}

export function isDateFormat(value: unknown): value is DateFormat {
  return DATE_FORMATS.some((format) => format === value);
}

export function isTimeZone(value: unknown): value is string {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length > TIME_ZONE_MAXIMUM_LENGTH
  ) {
    return false;
  }

  try {
    new Intl.DateTimeFormat(VALIDATION_LOCALE, { timeZone: value });

    return true;
  } catch {
    return false;
  }
}

export function storedPreferences(stored: {
  dateFormat: string;
  locale: string;
  notifyOverdueRent: boolean;
  notifyRenewalReminders: boolean;
  theme: string;
  timeZone: string;
}): Preferences {
  return {
    dateFormat: isDateFormat(stored.dateFormat)
      ? stored.dateFormat
      : DEFAULT_PREFERENCES.dateFormat,
    locale: isLocale(stored.locale)
      ? stored.locale
      : DEFAULT_PREFERENCES.locale,
    notifyOverdueRent: stored.notifyOverdueRent,
    notifyRenewalReminders: stored.notifyRenewalReminders,
    theme: isTheme(stored.theme) ? stored.theme : DEFAULT_PREFERENCES.theme,
    timeZone: isTimeZone(stored.timeZone)
      ? stored.timeZone
      : DEFAULT_PREFERENCES.timeZone,
  };
}
