'use client';

import { messages } from '@rent-hub/localization';
import { useSearchParams } from 'next/navigation';
import { useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';

function subscribe(): () => void {
  return () => {};
}

export function RecordSelection(): ReactNode {
  const record = useSearchParams().get('id');

  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );

  return (
    <>
      <p data-testid="record">
        {record
          ? `${messages.prototypeRecordLabel}: ${record}`
          : messages.prototypeMissingRecord}
      </p>
      {hydrated ? (
        <p data-testid="hydrated">{messages.prototypeHydrated}</p>
      ) : null}
    </>
  );
}
