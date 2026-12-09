import type { ReactNode } from 'react';

import { AppShell, SessionProvider } from '../_components';

export default function AppLayout({
  children,
}: {
  children: ReactNode;
}): ReactNode {
  return (
    <SessionProvider>
      <AppShell>{children}</AppShell>
    </SessionProvider>
  );
}
