import { Suspense } from 'react';
import type { ReactNode } from 'react';

import { NewDocument } from '..';

export default function NewDocumentPage(): ReactNode {
  return (
    <Suspense>
      <NewDocument />
    </Suspense>
  );
}
