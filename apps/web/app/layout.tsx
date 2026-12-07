import { LOCALE } from '@rent-hub/localization';
import type { ReactNode } from 'react';

export default function RootLayout({
  children,
}: {
  children: ReactNode;
}): ReactNode {
  return (
    <html lang={LOCALE}>
      <body>{children}</body>
    </html>
  );
}
