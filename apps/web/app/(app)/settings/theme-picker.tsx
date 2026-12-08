import { THEMES } from '@rent-hub/contracts';
import type { Theme } from '@rent-hub/contracts';
import { MESSAGES } from '@rent-hub/localization';
import { useId } from 'react';
import type { ReactNode } from 'react';

const THEME_NAMES: Record<Theme, string> = {
  atlantic: 'Atlantic',
  bento: 'Bento',
  casa: 'Casa',
  dark: 'Dark',
  ledger: 'Ledger',
};

const THEME_DESCRIPTIONS: Record<Theme, string> = {
  atlantic: MESSAGES.themeAtlanticDescription,
  bento: MESSAGES.themeBentoDescription,
  casa: MESSAGES.themeCasaDescription,
  dark: MESSAGES.themeDarkDescription,
  ledger: MESSAGES.themeLedgerDescription,
};

export function ThemePicker({
  onChange,
  saved,
  value,
}: {
  onChange(theme: Theme): void;
  saved: Theme;
  value: Theme;
}): ReactNode {
  const name = useId();

  const helpId = useId();

  return (
    <fieldset aria-describedby={helpId} className="theme-picker">
      <legend className="field__label">{MESSAGES.themeLabel}</legend>
      <p className="field__help" id={helpId}>
        {MESSAGES.themeHelp}
      </p>
      <div className="theme-picker__grid">
        {THEMES.map((theme) => (
          <label className="theme-card" key={theme}>
            <span
              aria-hidden="true"
              className="theme-card__preview"
              data-theme={theme}
            >
              <span className="theme-card__nav" />
              <span className="theme-card__page">
                <span className="theme-card__bar" />
                <span className="theme-card__block" />
                <span className="theme-card__button" />
              </span>
            </span>
            <span className="theme-card__choice">
              <input
                checked={value === theme}
                name={name}
                onChange={() => onChange(theme)}
                type="radio"
                value={theme}
              />
              <span className="theme-card__name">{THEME_NAMES[theme]}</span>
              {saved === theme ? (
                <span className="theme-card__saved">{MESSAGES.themeSaved}</span>
              ) : null}
            </span>
            <span className="theme-card__description">
              {THEME_DESCRIPTIONS[theme]}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
