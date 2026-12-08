'use client';

import { MESSAGES } from '@rent-hub/localization';
import { useId, useState } from 'react';
import type { ReactNode } from 'react';

const PASSWORD_TYPE = 'password';

const TEXT_TYPE = 'text';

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
