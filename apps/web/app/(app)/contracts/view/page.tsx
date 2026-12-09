import { Suspense } from 'react';
import type { ReactNode } from 'react';

import { ContractView } from '..';

export default function ContractPage(): ReactNode {
  return (
    <Suspense>
      <ContractView />
    </Suspense>
  );
}
