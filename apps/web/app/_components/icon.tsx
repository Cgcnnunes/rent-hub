import type { ReactNode } from 'react';

import type { IconName } from './navigation';

const PATHS: Record<IconName, string> = {
  activity: 'M3 12h4l3-8 4 16 3-8h4',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  contracts: 'M7 3h8l4 4v14H7zM15 3v4h4M10 12h6M10 16h6',
  dashboard: 'M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z',
  deleted: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
  documents: 'M4 6h6l2 2h8v11H4z',
  expenses: 'M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6',
  maintenance: 'M14 6a4 4 0 0 0 5 5l-8 8a2 2 0 0 1-3-3l8-8a4 4 0 0 0-2-2z',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  notifications: 'M6 17V11a6 6 0 0 1 12 0v6l2 2H4zM10 21h4',
  payments: 'M3 6h18v12H3zM3 10h18M7 15h4',
  properties: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6',
  reports: 'M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-3',
  settings:
    'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1',
  tenants:
    'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20a6 6 0 0 1 12 0M17 11a3 3 0 0 0 0-6M21 20a6 6 0 0 0-4-5.6',
};

export function Icon({ name }: { name: IconName }): ReactNode {
  return (
    <svg
      aria-hidden="true"
      className="icon"
      fill="none"
      focusable="false"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
