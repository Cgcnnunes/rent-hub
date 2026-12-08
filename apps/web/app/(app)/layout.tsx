import type { ReactNode } from 'react';

import { AppShell } from '../_components/app-shell';
import { SessionProvider } from '../_components/session';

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
