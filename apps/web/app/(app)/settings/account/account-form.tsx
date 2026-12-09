'use client';

import { MESSAGES } from '@rent-hub/localization';
import { useId, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { ACCOUNT_NAME_MAXIMUM_LENGTH } from '@rent-hub/contracts';

import { Panel } from '../../../_components/page-header';
import { useSession } from '../../../_components/session';
import { failureMessage } from '../../../_lib/messages';
import { IDLE, SAVED, SAVING, SaveStatus } from '../save-status';
import type { SaveState } from '../save-status';

function OwnerForm({
  accountId,
  initialName,
}: {
  accountId: string;
  initialName: string;
}): ReactNode {
  const { renameAccount } = useSession();

  const [name, setName] = useState(initialName);

  const [state, setState] = useState<SaveState>(IDLE);

  const nameId = useId();

  const helpId = useId();

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();

    const trimmed = name.trim();

    if (
      trimmed.length === 0 ||
      [...trimmed].length > ACCOUNT_NAME_MAXIMUM_LENGTH
    ) {
      setState({ kind: 'failed', message: MESSAGES.accountNameInvalid });

      return;
    }

    setState(SAVING);

    void renameAccount(trimmed).then((result) => {
      setState(
        result.ok ? SAVED : { kind: 'failed', message: failureMessage(result) },
      );
    });
  };

  return (
    <form className="form" key={accountId} noValidate onSubmit={submit}>
      <div className="field">
        <label className="field__label" htmlFor={nameId}>
          {MESSAGES.accountNameLabel}
        </label>
        <input
          aria-describedby={helpId}
          autoComplete="off"
          className="input"
          id={nameId}
          maxLength={ACCOUNT_NAME_MAXIMUM_LENGTH}
          onChange={(event) => {
            setName(event.target.value);

            setState(IDLE);
          }}
          type="text"
          value={name}
        />
        <p className="field__help" id={helpId}>
          {MESSAGES.accountNameHelp}
        </p>
      </div>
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
  );
}

export function AccountForm(): ReactNode {
  const { account } = useSession();

  return (
    <Panel
      description={MESSAGES.accountSettingsDescription}
      title={MESSAGES.accountSettingsTitle}
    >
      {account.role === 'owner' ? (
        <OwnerForm
          accountId={account.id}
          initialName={account.name ?? ''}
          key={account.id}
        />
      ) : (
        <p className="notice">{MESSAGES.accountOwnerOnly}</p>
      )}
    </Panel>
  );
}
