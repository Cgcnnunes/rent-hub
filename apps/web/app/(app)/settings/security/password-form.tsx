'use client';

import { MESSAGES } from '@rent-hub/localization';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { ErrorCodeEnum, RequestFieldEnum } from '@rent-hub/contracts';

import { PasswordField } from '../../../_components/fields';
import { Panel } from '../../../_components/page-header';
import { useSession } from '../../../_components/session';
import type { ApiFailure } from '../../../_lib/api';
import { isAcceptablePassword } from '../../../_lib/auth-api';
import { failureMessage } from '../../../_lib/messages';
import { IDLE, SAVING, SaveStatus } from '../save-status';
import type { SaveState } from '../save-status';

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
