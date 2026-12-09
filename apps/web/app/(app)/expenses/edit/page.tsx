import { Suspense } from 'react';
import type { ReactNode } from 'react';

import { ExpenseEdit } from '../expense-edit';

export default function EditExpensePage(): ReactNode {
  return (
    <Suspense>
      <ExpenseEdit />
    </Suspense>
  );
}
