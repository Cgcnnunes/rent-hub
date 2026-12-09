'use client';

import { MESSAGES } from '@rent-hub/localization';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';

import type { ApiFailure, Outcome } from '../_lib';
import { failureMessage } from '../_lib';

import { EmailField, FormError } from './fields';

// The state of a form that sends an address, checked first, and then shows that it is done.
export interface EmailForm {
  busy: boolean;
  done: boolean;
  email: string;
  error: string | null;
  setEmail: (email: string) => void;
  submit: (event: FormEvent<HTMLFormElement>) => void;
}

export function useEmailForm({
  check = () => null,
  failureOf = failureMessage,
  initialEmail = '',
  send,
}: {
  // Another problem to report before sending, if any.
  check?: () => string | null;
  failureOf?: (failure: ApiFailure) => string;
  initialEmail?: string;
  send: (email: string) => Promise<Outcome>;
}): EmailForm {
  const [email, setEmail] = useState(initialEmail);

  const [error, setError] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);

  const [done, setDone] = useState(false);

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();

    const address = email.trim();

    const problem = address.length === 0 ? MESSAGES.emailRequired : check();

    if (problem) {
      setError(problem);

      return;
    }

    setBusy(true);

    setError(null);

    void send(address).then((result) => {
      setBusy(false);

      if (result.ok) {
        setDone(true);
      } else {
        setError(failureOf(result));
      }
    });
  };

  return { busy, done, email, error, setEmail, submit };
}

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
  const { busy, done, email, error, setEmail, submit } = useEmailForm({
    initialEmail,
    send,
  });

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
