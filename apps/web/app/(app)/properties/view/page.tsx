import { Suspense } from 'react';
import type { ReactNode } from 'react';

import { PropertyView } from '../property-view';

export default function PropertyPage(): ReactNode {
  return (
    <Suspense>
      <PropertyView />
    </Suspense>
  );
}
