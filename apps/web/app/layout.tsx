import { DEFAULT_PREFERENCES } from '@rent-hub/contracts';
import { LOCALE, MESSAGES } from '@rent-hub/localization';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

import './globals.css';

export const metadata: Metadata = { title: MESSAGES.productName };

export const viewport: Viewport = { initialScale: 1, width: 'device-width' };

export default function RootLayout({
  children,
}: {
  children: ReactNode;
}): ReactNode {
  return (
    <html data-theme={DEFAULT_PREFERENCES.theme} lang={LOCALE}>
      <body>{children}</body>
    </html>
  );
}
