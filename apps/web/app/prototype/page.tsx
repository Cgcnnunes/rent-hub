import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import { Suspense } from 'react';
import type { ReactNode } from 'react';

import { RecordSelection } from './record-selection';

export default function Prototype(): ReactNode {
  return (
    <main>
      <h1>{MESSAGES.prototypeTitle}</h1>
      <Suspense>
        <RecordSelection />
      </Suspense>
      <Link href="/">{MESSAGES.prototypeHomeLink}</Link>
    </main>
  );
}
