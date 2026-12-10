'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { TOKEN_FRAGMENT_PREFIX } from '@rent-hub/contracts';

const HASH_EVENT = 'hashchange';

function subscribe(notify: () => void): () => void {
  window.addEventListener(HASH_EVENT, notify);

  return () => {
    window.removeEventListener(HASH_EVENT, notify);
  };
}

function readHash(): string {
  return window.location.hash;
}

function readNothing(): null {
  return null;
}

// The fragment is unknown while the page is prerendered, which is reported as null.
export function useLocationHash(): string | null {
  return useSyncExternalStore(subscribe, readHash, readNothing);
}

export interface LinkToken {
  ready: boolean;
  token: string | null;
}

// Email links carry their secret after "#", which browsers never send to a server.
export function useLinkToken(): LinkToken {
  const hash = useLocationHash();

  if (hash === null) return { ready: false, token: null };

  const token = hash.startsWith(TOKEN_FRAGMENT_PREFIX)
    ? hash.slice(TOKEN_FRAGMENT_PREFIX.length)
    : '';

  return { ready: true, token: token.length > 0 ? token : null };
}

const NOT_STARTED = -1;

interface Attempt<Result> {
  number: number;
  outcome: Result;
}

// Sends the link token once for each attempt; retry() sends it again. A token works once, so a repeated effect run must not send it twice.
export function useTokenAttempt<Result>(
  token: string | null,
  send: (token: string) => Promise<Result>,
): { outcome: Result | null; retry: () => void } {
  const [attempt, setAttempt] = useState(0);

  const [finished, setFinished] = useState<Attempt<Result> | null>(null);

  const started = useRef(NOT_STARTED);

  useEffect(() => {
    if (token === null || started.current === attempt) return;

    started.current = attempt;

    void send(token).then((outcome) => {
      setFinished({ number: attempt, outcome });
    });
    // The token and the attempt name everything the request reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, token]);

  return {
    outcome: finished?.number === attempt ? finished.outcome : null,
    retry: () => setAttempt((previous) => previous + 1),
  };
}
