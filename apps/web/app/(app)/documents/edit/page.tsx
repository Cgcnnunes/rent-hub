import { Suspense } from 'react';
import type { ReactNode } from 'react';

import { DocumentEdit } from '../document-edit';

export default function EditDocumentPage(): ReactNode {
  return (
    <Suspense>
      <DocumentEdit />
    </Suspense>
  );
}
