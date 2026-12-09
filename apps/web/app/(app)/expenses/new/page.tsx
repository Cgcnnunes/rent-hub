import { Suspense } from 'react';
import type { ReactNode } from 'react';

import { ExpenseSteps } from '../expense-steps';

export default function NewExpensePage(): ReactNode {
  return (
    <Suspense>
      <ExpenseSteps />
    </Suspense>
  );
}
