import { MESSAGES } from '@rent-hub/localization';
import type { ReactNode } from 'react';

export type SaveState =
  | { kind: 'failed'; message: string }
  | { kind: 'idle' }
  | { kind: 'saved' }
  | { kind: 'saving' };

export const IDLE: SaveState = { kind: 'idle' };

export const SAVING: SaveState = { kind: 'saving' };

export const SAVED: SaveState = { kind: 'saved' };

export function SaveStatus({ state }: { state: SaveState }): ReactNode {
  if (state.kind === 'failed') {
    return (
      <p className="notice notice--danger" role="alert">
        {state.message}
      </p>
    );
  }

  return (
    <p className="form__status" role="status">
      {state.kind === 'saving' ? MESSAGES.saving : null}
      {state.kind === 'saved' ? MESSAGES.saved : null}
    </p>
  );
}
