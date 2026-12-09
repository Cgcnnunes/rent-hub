'use client';

import { useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';

// The state of a page that sends changes: whether one is running, its error, and the announced result.
export interface ActionStatus {
  busy: boolean;
  error: string | null;
  setBusy: Dispatch<SetStateAction<boolean>>;
  setError: Dispatch<SetStateAction<string | null>>;
  setStatus: Dispatch<SetStateAction<string>>;
  status: string;
}

export function useActionStatus(): ActionStatus {
  const [busy, setBusy] = useState(false);

  const [error, setError] = useState<string | null>(null);

  const [status, setStatus] = useState('');

  return { busy, error, setBusy, setError, setStatus, status };
}
