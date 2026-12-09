'use client';

import { useState } from 'react';
import type { Dispatch, ReactNode, SetStateAction } from 'react';

import type { ApiFailure, ApiResult } from '../_lib';

import { ConfirmDialog } from './confirm-dialog';
import { Panel } from './page-header';

type Setter<Value> = Dispatch<SetStateAction<Value>>;

// The shared state of an edit page that can also delete its record.
export interface EditState {
  busy: boolean;
  confirming: boolean;
  deleted: boolean;
  error: string | null;
  message: string | null;
  setBusy: Setter<boolean>;
  setConfirming: Setter<boolean>;
  setDeleted: Setter<boolean>;
  setError: Setter<string | null>;
  setMessage: Setter<string | null>;
}

export function useEditState(): EditState {
  const [busy, setBusy] = useState(false);

  const [confirming, setConfirming] = useState(false);

  const [deleted, setDeleted] = useState(false);

  const [error, setError] = useState<string | null>(null);

  const [message, setMessage] = useState<string | null>(null);

  return {
    busy,
    confirming,
    deleted,
    error,
    message,
    setBusy,
    setConfirming,
    setDeleted,
    setError,
    setMessage,
  };
}

// Sends the deletion; a failure stays in the confirmation, a success marks the record deleted.
export async function deleteRecord(
  state: EditState,
  request: () => Promise<ApiResult<true>>,
  failureOf: (failure: ApiFailure) => string,
): Promise<void> {
  state.setBusy(true);
  state.setError(null);

  const result = await request();

  state.setBusy(false);

  if (!result.ok) {
    state.setError(failureOf(result));

    return;
  }

  state.setConfirming(false);
  state.setDeleted(true);
}

// A panel with a delete button that asks for confirmation before deleting.
export function DeletePanel({
  confirmDescription,
  description,
  label,
  onConfirm,
  state,
}: {
  confirmDescription: string;
  description: string;
  label: string;
  onConfirm: () => void;
  state: EditState;
}): ReactNode {
  const { busy, confirming, error, setConfirming, setError, setMessage } =
    state;

  return (
    <>
      <Panel description={description} title={label}>
        <div className="form__actions">
          <button
            className="button button--danger"
            disabled={busy}
            onClick={() => {
              setError(null);
              setMessage(null);
              setConfirming(true);
            }}
            type="button"
          >
            {label}
          </button>
        </div>
      </Panel>
      <ConfirmDialog
        busy={busy}
        confirmLabel={label}
        description={confirmDescription}
        error={confirming ? error : null}
        onCancel={() => {
          setError(null);
          setConfirming(false);
        }}
        onConfirm={onConfirm}
        open={confirming}
        title={label}
      />
    </>
  );
}
