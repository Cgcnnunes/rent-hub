import { Suspense } from 'react';
import type { ReactNode } from 'react';

import { MaintenanceEdit } from '../maintenance-edit';

export default function EditMaintenancePage(): ReactNode {
  return (
    <Suspense>
      <MaintenanceEdit />
    </Suspense>
  );
}
