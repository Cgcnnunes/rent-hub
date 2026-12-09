'use client';

import { useSyncExternalStore } from 'react';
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
