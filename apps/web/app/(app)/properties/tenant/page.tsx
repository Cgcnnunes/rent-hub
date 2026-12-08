import { Suspense } from 'react';
import type { ReactNode } from 'react';

import { EditTenant } from '../tenant-edit';

export default function EditTenantPage(): ReactNode {
  return (
    <Suspense>
      <EditTenant />
    </Suspense>
  );
}
