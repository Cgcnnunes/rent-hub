import { Suspense } from 'react';
import type { ReactNode } from 'react';

import { EditProperty } from '..';

export default function EditPropertyPage(): ReactNode {
  return (
    <Suspense>
      <EditProperty />
    </Suspense>
  );
}
