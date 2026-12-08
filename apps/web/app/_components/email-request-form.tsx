'use client';

import { MESSAGES } from '@rent-hub/localization';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';

import type { Outcome } from '../_lib/auth-api';
import { failureMessage } from '../_lib/messages';

import { EmailField, FormError } from './fields';

// Asks for an address and always ends with the same message, so the page never shows whether the address is registered.
export function EmailRequestForm({
  doneMessage,
  initialEmail = '',
  send,
  submitLabel,
}: {
  doneMessage: string;
  initialEmail?: string;
  send: (email: string) => Promise<Outcome>;
  submitLabel: string;
}): ReactNode {
  const [email, setEmail] = useState(initialEmail);

  const [error, setError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);

  const [done, setDone] = useState(false);

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();

    const address = email.trim();

    if (address.length === 0) {
      setError(MESSAGES.emailRequired);

      return;
    }

    setBusy(true);

    setError(null);

    void send(address).then((result) => {
      setBusy(false);

      if (result.ok) {
        setDone(true);
      } else {
        setError(failureMessage(result));
      }
    });
  };

  if (done) {
    return (
      <p className="notice" role="status">
        {doneMessage}
      </p>
    );
  }

  return (
    <form className="form" noValidate onSubmit={submit}>
      <FormError message={error} />
      <EmailField onChange={setEmail} value={email} />
      <div className="form__actions">
        <button
          className="button button--primary"
          disabled={busy}
          type="submit"
        >
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
