import { Suspense } from 'react';
import type { ReactNode } from 'react';

import { UploadSteps } from '..';

export default function NewDocumentPage(): ReactNode {
  return (
    <Suspense>
      <UploadSteps />
    </Suspense>
  );
}
