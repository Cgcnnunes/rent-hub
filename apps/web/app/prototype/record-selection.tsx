'use client';

import { MESSAGES } from '@rent-hub/localization';
import { useSearchParams } from 'next/navigation';
import { useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';

const RECORD_PARAMETER = 'id';

function subscribe(): () => void {
  return () => {};
}

export function RecordSelection(): ReactNode {
  const record = useSearchParams().get(RECORD_PARAMETER);

  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );

  return (
    <>
      <p data-testid="record">
        {record
          ? `${MESSAGES.prototypeRecordLabel}: ${record}`
          : MESSAGES.prototypeMissingRecord}
      </p>
      {hydrated ? (
        <p data-testid="hydrated">{MESSAGES.prototypeHydrated}</p>
      ) : null}
    </>
  );
}
