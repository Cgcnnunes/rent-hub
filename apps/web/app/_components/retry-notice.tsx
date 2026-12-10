import { MESSAGES } from '@rent-hub/localization';
import type { ReactNode } from 'react';

// A loading failure with a button that tries again.
export function RetryNotice({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}): ReactNode {
  return (
    <>
      <p className="notice notice--danger" role="alert">
        {message}
      </p>
      <div className="form__actions">
        <button className="button" onClick={onRetry} type="button">
          {MESSAGES.retry}
        </button>
      </div>
    </>
  );
}
