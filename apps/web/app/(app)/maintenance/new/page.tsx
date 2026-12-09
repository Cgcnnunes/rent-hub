import { Suspense } from 'react';
import type { ReactNode } from 'react';

import { MaintenanceSteps } from '..';

export default function NewMaintenancePage(): ReactNode {
  return (
    <Suspense>
      <MaintenanceSteps />
    </Suspense>
  );
}
