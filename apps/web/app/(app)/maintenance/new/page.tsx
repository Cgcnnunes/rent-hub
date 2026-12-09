import { Suspense } from 'react';
import type { ReactNode } from 'react';

import { MaintenanceSteps } from '../maintenance-steps';

export default function NewMaintenancePage(): ReactNode {
  return (
    <Suspense>
      <MaintenanceSteps />
    </Suspense>
  );
}
