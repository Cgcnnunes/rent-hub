'use client';

import { MESSAGES } from '@rent-hub/localization';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { ErrorCodeEnum, RequestFieldEnum } from '@rent-hub/contracts';

import { Panel, PasswordField, useSession } from '../../../_components';
import type { ApiFailure } from '../../../_lib';
import { failureMessage, isAcceptablePassword } from '../../../_lib';
import { IDLE, SAVING, SaveStatus } from '..';
import type { SaveState } from '..';

function changeMessage(failure: ApiFailure): string {
  if (failure.code !== ErrorCodeEnum.VALIDATION_FAILED)
    return failureMessage(failure);

  return failure.fields.includes(RequestFieldEnum.CURRENT_PASSWORD)
    ? MESSAGES.passwordCurrentWrong
    : MESSAGES.passwordInvalid;
}

export function PasswordForm(): ReactNode {
  const { changePassword } = useSession();

  const [current, setCurrent] = useState('');

  const [next, setNext] = useState('');

  const [state, setState] = useState<SaveState>(IDLE);

  const fail = (message: string): void => {
    setState({ kind: 'failed', message });
  };

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();

    if (current.length === 0) {
      fail(MESSAGES.passwordCurrentRequired);

      return;
    }

    if (!isAcceptablePassword(next)) {
      fail(MESSAGES.passwordInvalid);

      return;
    }

    setState(SAVING);

    // A successful change ends the session and leaves this page.
    void changePassword(current, next).then((result) => {
      if (!result.ok) fail(changeMessage(result));
    });
  };

  return (
    <Panel
      description={MESSAGES.securityDescription}
      title={MESSAGES.passwordChangeTitle}
    >
      <form className="form" noValidate onSubmit={submit}>
        <p className="notice">{MESSAGES.passwordChangeWarning}</p>
        <PasswordField
          autoComplete="current-password"
          label={MESSAGES.currentPasswordLabel}
          onChange={(value) => {
            setCurrent(value);

            setState(IDLE);
          }}
          value={current}
        />
        <PasswordField
          autoComplete="new-password"
          help={MESSAGES.passwordHelp}
          label={MESSAGES.newPasswordLabel}
          onChange={(value) => {
            setNext(value);

            setState(IDLE);
          }}
          value={next}
        />
        <div className="form__actions">
          <button
            className="button button--primary"
            disabled={state.kind === 'saving'}
            type="submit"
          >
            {MESSAGES.passwordChangeSubmit}
          </button>
          <SaveStatus state={state} />
        </div>
      </form>
    </Panel>
  );
}
