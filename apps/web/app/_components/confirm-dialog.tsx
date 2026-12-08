'use client';

import { MESSAGES } from '@rent-hub/localization';
import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';

// A modal confirmation for an action that cannot be undone from the page. Escape and "Cancelar" both cancel.
export function ConfirmDialog({
  busy,
  confirmLabel,
  description,
  error,
  onCancel,
  onConfirm,
  open,
  title,
}: {
  busy: boolean;
  confirmLabel: string;
  description: string;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
  open: boolean;
  title: string;
}): ReactNode {
  const dialog = useRef<HTMLDialogElement>(null);

  const titleId = useId();

  const descriptionId = useId();

  useEffect(() => {
    const element = dialog.current;

    if (!element) return;

    if (open && !element.open) element.showModal();

    if (!open && element.open) element.close();
  }, [open]);

  return (
    <dialog
      aria-describedby={descriptionId}
      aria-labelledby={titleId}
      className="dialog"
      onCancel={(event) => {
        event.preventDefault();

        if (!busy) onCancel();
      }}
      ref={dialog}
    >
      <h2 className="panel__title" id={titleId}>
        {title}
      </h2>
      <p id={descriptionId}>{description}</p>
      {error ? (
        <p className="notice notice--danger" role="alert">
          {error}
        </p>
      ) : null}
      <div className="form__actions">
        <button
          className="button button--danger"
          disabled={busy}
          onClick={onConfirm}
          type="button"
        >
          {confirmLabel}
        </button>
        <button
          className="button"
          disabled={busy}
          onClick={onCancel}
          type="button"
        >
          {MESSAGES.cancel}
        </button>
      </div>
    </dialog>
  );
}
