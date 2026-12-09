import { Suspense } from 'react';
import type { ReactNode } from 'react';

import { EditTenant } from '..';

export default function EditTenantPage(): ReactNode {
  return (
    <Suspense>
      <EditTenant />
    </Suspense>
  );
}
