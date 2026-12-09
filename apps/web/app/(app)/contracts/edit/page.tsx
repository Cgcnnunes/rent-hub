import { Suspense } from 'react';
import type { ReactNode } from 'react';

import { EditContract } from '..';

export default function EditContractPage(): ReactNode {
  return (
    <Suspense>
      <EditContract />
    </Suspense>
  );
}
