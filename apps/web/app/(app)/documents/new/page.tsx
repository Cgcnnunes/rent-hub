import { Suspense } from 'react';
import type { ReactNode } from 'react';

import { UploadSteps } from '../upload-steps';

export default function NewDocumentPage(): ReactNode {
  return (
    <Suspense>
      <UploadSteps />
    </Suspense>
  );
}
