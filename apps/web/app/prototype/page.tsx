import { messages } from '@rent-hub/localization';
import Link from 'next/link';
import { Suspense } from 'react';
import type { ReactNode } from 'react';

import { RecordSelection } from './record-selection';

export default function Prototype(): ReactNode {
  return (
    <main>
      <h1>{messages.prototypeTitle}</h1>
      <Suspense>
        <RecordSelection />
      </Suspense>
      <Link href="/">{messages.prototypeHomeLink}</Link>
    </main>
  );
}
