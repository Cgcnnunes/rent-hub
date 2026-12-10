'use client';

import { MESSAGES } from '@rent-hub/localization';
import { useId, useState } from 'react';
import type { ReactNode } from 'react';

const PASSWORD_TYPE = 'password';

const TEXT_TYPE = 'text';

const ID_SEPARATOR = ' ';

// The ids that tie a field to its label, help and error; describedBy names the help and error that are shown.
export function useFieldIds(
  help: string | null | undefined,
  error: string | null | undefined,
): {
  describedBy: string | undefined;
  errorId: string;
  helpId: string;
  id: string;
} {
  const id = useId();

  const helpId = useId();

  const errorId = useId();

  const describedBy =
    [help ? helpId : null, error ? errorId : null]
      .filter((entry) => entry !== null)
      .join(ID_SEPARATOR) || undefined;

  return { describedBy, errorId, helpId, id };
}

export function EmailField({
  onChange,
  value,
}: {
  onChange: (value: string) => void;
  value: string;
}): ReactNode {
  const id = useId();

  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {MESSAGES.signInEmailLabel}
      </label>
      <input
        autoComplete="email"
        className="input"
        id={id}
        inputMode="email"
        onChange={(event) => onChange(event.target.value)}
        type="email"
        value={value}
      />
    </div>
  );
}

export function PasswordField({
  autoComplete,
  help,
  label,
  onChange,
  value,
}: {
  autoComplete: 'current-password' | 'new-password';
  help?: string;
  label: string;
  onChange: (value: string) => void;
  value: string;
}): ReactNode {
  const [shown, setShown] = useState(false);

  const id = useId();

  const helpId = useId();

  const toggleId = useId();

  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <input
        aria-describedby={help ? helpId : undefined}
        autoComplete={autoComplete}
        className="input"
        id={id}
        onChange={(event) => onChange(event.target.value)}
        type={shown ? TEXT_TYPE : PASSWORD_TYPE}
        value={value}
      />
      {help ? (
        <p className="field__help" id={helpId}>
          {help}
        </p>
      ) : null}
      <div className="field__check">
        <input
          checked={shown}
          id={toggleId}
          onChange={(event) => setShown(event.target.checked)}
          type="checkbox"
        />
        <label htmlFor={toggleId}>
          {MESSAGES.passwordShow} ({label})
        </label>
      </div>
    </div>
  );
}

export function FormError({ message }: { message: string | null }): ReactNode {
  return message ? (
    <p className="notice notice--danger" role="alert">
      {message}
    </p>
  ) : null;
}

export function RadioChoice<Value extends string>({
  legend,
  onChange,
  options,
  value,
}: {
  legend: string;
  onChange: (value: Value) => void;
  options: readonly { label: string; value: Value }[];
  value: Value;
}): ReactNode {
  const group = useId();

  return (
    <fieldset className="choice">
      <legend className="field__label">{legend}</legend>
      {options.map((option) => (
        <label className="choice__option" key={option.value}>
          <input
            checked={value === option.value}
            name={group}
            onChange={() => onChange(option.value)}
            type="radio"
            value={option.value}
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}

// The save button of a form, with a cancel button when the form can be closed.
export function SaveActions({
  busy,
  onCancel,
}: {
  busy: boolean;
  onCancel?: () => void;
}): ReactNode {
  return (
    <div className="form__actions">
      <button className="button button--primary" disabled={busy} type="submit">
        {MESSAGES.save}
      </button>
      {onCancel ? (
        <button
          className="button"
          disabled={busy}
          onClick={onCancel}
          type="button"
        >
          {MESSAGES.cancel}
        </button>
      ) : null}
    </div>
  );
}

// The help and the error under a field, with the ids its input refers to.
export function FieldNotes({
  error,
  errorId,
  help,
  helpId,
}: {
  error?: string | null;
  errorId: string;
  help?: string | null;
  helpId: string;
}): ReactNode {
  return (
    <>
      {help ? (
        <p className="field__help" id={helpId}>
          {help}
        </p>
      ) : null}
      {error ? (
        <p className="field__error" id={errorId}>
          {error}
        </p>
      ) : null}
    </>
  );
}
