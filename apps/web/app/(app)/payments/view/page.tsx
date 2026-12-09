import { Suspense } from 'react';
import type { ReactNode } from 'react';

import { RentView } from '..';

export default function RentPage(): ReactNode {
  return (
    <Suspense>
      <RentView />
    </Suspense>
  );
}
