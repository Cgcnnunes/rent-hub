import { Suspense } from 'react';
import type { ReactNode } from 'react';

import { EditContract } from '../contract-wizard';

export default function EditContractPage(): ReactNode {
  return (
    <Suspense>
      <EditContract />
    </Suspense>
  );
}
