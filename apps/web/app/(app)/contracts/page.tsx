import type { ReactNode } from 'react';

import { ContractList } from './contract-list';

export default function ContractsPage(): ReactNode {
  return <ContractList past={false} />;
}
