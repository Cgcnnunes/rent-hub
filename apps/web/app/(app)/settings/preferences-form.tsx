'use client';

import { DATE_FORMATS, LOCALES } from '@rent-hub/contracts';
import type { Locale, Preferences } from '@rent-hub/contracts';
import { MESSAGES, formatDate, formatMoney } from '@rent-hub/localization';
import { useEffect, useId, useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';

import { Panel, useSession } from '../../_components';
import { failureMessage } from '../../_lib';

import { IDLE, SAVED, SAVING, SaveStatus } from './save-status';
import type { SaveState } from './save-status';
import { ThemePicker } from './theme-picker';

const LOCALE_LABELS: Record<Locale, string> = {
  'pt-PT': MESSAGES.preferencesLocalePortuguese,
};

const EXAMPLE_AMOUNT_IN_CENTS = 123_456;

const EXAMPLE_DATE = new Date('2026-12-31T12:00:00.000Z');

function timeZones(current: string): string[] {
  const zones = Intl.supportedValuesOf('timeZone');

  return zones.includes(current) ? zones : [current, ...zones];
}

export function PreferencesForm(): ReactNode {
  const { preferences, previewTheme, savePreferences } = useSession();

  const [draft, setDraft] = useState<Preferences>(preferences);

  const [state, setState] = useState<SaveState>(IDLE);

  const localeId = useId();

  const dateFormatId = useId();

  const timeZoneId = useId();

  const zones = useMemo(
    () => timeZones(preferences.timeZone),
    [preferences.timeZone],
  );

  useEffect(() => () => previewTheme(null), [previewTheme]);

  const change = (changes: Partial<Preferences>): void => {
    setDraft((previous) => ({ ...previous, ...changes }));

    setState(IDLE);
  };

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();

    setState(SAVING);

    void savePreferences({
      dateFormat: draft.dateFormat,
      locale: draft.locale,
      notifyOverdueRent: draft.notifyOverdueRent,
      notifyRenewalReminders: draft.notifyRenewalReminders,
      theme: draft.theme,
      timeZone: draft.timeZone,
    }).then((result) => {
      if (result.ok) previewTheme(null);

      setState(
        result.ok ? SAVED : { kind: 'failed', message: failureMessage(result) },
      );
    });
  };

  return (
    <Panel
      description={MESSAGES.preferencesDescription}
      title={MESSAGES.preferencesTitle}
    >
      <form className="form" onSubmit={submit}>
        <ThemePicker
          onChange={(theme) => {
            change({ theme });

            previewTheme(theme);
          }}
          saved={preferences.theme}
          value={draft.theme}
        />
        <div className="field">
          <label className="field__label" htmlFor={localeId}>
            {MESSAGES.preferencesLocaleLabel}
          </label>
          <select
            className="select"
            id={localeId}
            onChange={(event) => {
              const locale = LOCALES.find(
                (candidate) => candidate === event.target.value,
              );

              if (locale) change({ locale });
            }}
            value={draft.locale}
          >
            {LOCALES.map((locale) => (
              <option key={locale} value={locale}>
                {LOCALE_LABELS[locale]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="field__label" htmlFor={dateFormatId}>
            {MESSAGES.preferencesDateFormatLabel}
          </label>
          <select
            className="select"
            id={dateFormatId}
            onChange={(event) => {
              const dateFormat = DATE_FORMATS.find(
                (candidate) => candidate === event.target.value,
              );

              if (dateFormat) change({ dateFormat });
            }}
            value={draft.dateFormat}
          >
            {DATE_FORMATS.map((format) => (
              <option key={format} value={format}>
                {format}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="field__label" htmlFor={timeZoneId}>
            {MESSAGES.preferencesTimeZoneLabel}
          </label>
          <select
            className="select"
            id={timeZoneId}
            onChange={(event) => change({ timeZone: event.target.value })}
            value={draft.timeZone}
          >
            {zones.map((zone) => (
              <option key={zone} value={zone}>
                {zone}
              </option>
            ))}
          </select>
        </div>
        <fieldset className="choice">
          <legend className="field__label">
            {MESSAGES.preferencesNotifyLabel}
          </legend>
          <label className="choice__option">
            <input
              checked={draft.notifyOverdueRent}
              onChange={(event) =>
                change({ notifyOverdueRent: event.target.checked })
              }
              type="checkbox"
            />
            {MESSAGES.preferencesNotifyOverdueRent}
          </label>
          <label className="choice__option">
            <input
              checked={draft.notifyRenewalReminders}
              onChange={(event) =>
                change({ notifyRenewalReminders: event.target.checked })
              }
              type="checkbox"
            />
            {MESSAGES.preferencesNotifyRenewalReminders}
          </label>
        </fieldset>
        <dl className="preview">
          <div>
            <dt>{MESSAGES.preferencesPreviewDate}</dt>
            <dd data-testid="date-preview">
              {formatDate(EXAMPLE_DATE, draft)}
            </dd>
          </div>
          <div>
            <dt>{MESSAGES.preferencesPreviewCurrency}</dt>
            <dd>{formatMoney(EXAMPLE_AMOUNT_IN_CENTS, draft.locale)}</dd>
          </div>
        </dl>
        <div className="form__actions">
          <button
            className="button button--primary"
            disabled={state.kind === 'saving'}
            type="submit"
          >
            {MESSAGES.save}
          </button>
          <SaveStatus state={state} />
        </div>
      </form>
    </Panel>
  );
}
