import { Suspense } from 'react';
import type { ReactNode } from 'react';

import { ExpenseEdit } from '..';

export default function EditExpensePage(): ReactNode {
  return (
    <Suspense>
      <ExpenseEdit />
    </Suspense>
  );
}
