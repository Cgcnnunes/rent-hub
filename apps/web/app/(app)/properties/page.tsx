import type { ReactNode } from 'react';

import { PropertyList } from './property-list';

export default function PropertiesPage(): ReactNode {
  return <PropertyList archived={false} />;
}
