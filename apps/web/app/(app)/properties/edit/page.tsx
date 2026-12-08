import { Suspense } from 'react';
import type { ReactNode } from 'react';

import { EditProperty } from '../property-form';

export default function EditPropertyPage(): ReactNode {
  return (
    <Suspense>
      <EditProperty />
    </Suspense>
  );
}
