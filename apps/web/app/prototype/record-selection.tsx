'use client';

import { MESSAGES } from '@rent-hub/localization';
import { useSearchParams } from 'next/navigation';
import { useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';

import { PageParameterEnum } from '../_lib/paths';

function subscribe(): () => void {
  return () => {};
}

export function RecordSelection(): ReactNode {
  const record = useSearchParams().get(PageParameterEnum.ID);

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
