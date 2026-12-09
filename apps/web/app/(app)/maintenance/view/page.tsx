import { Suspense } from 'react';
import type { ReactNode } from 'react';

import { MaintenanceView } from '..';

export default function ViewMaintenancePage(): ReactNode {
  return (
    <Suspense>
      <MaintenanceView />
    </Suspense>
  );
}
