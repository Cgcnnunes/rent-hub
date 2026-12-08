import { DEFAULT_PREFERENCES, THEMES } from '@rent-hub/contracts';
import { LOCALE, MESSAGES } from '@rent-hub/localization';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

import { THEME_STORAGE_KEY } from './_lib/storage';

import './globals.css';

export const metadata: Metadata = { title: MESSAGES.productName };

export const viewport: Viewport = { initialScale: 1, width: 'device-width' };

// Applies the theme cached for a signed-in user before the first paint. The database
// value replaces it as soon as the session has loaded.
const CACHED_THEME_SCRIPT = `try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(${JSON.stringify(THEMES)}.indexOf(t)>=0)document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({
  children,
}: {
  children: ReactNode;
}): ReactNode {
  return (
    <html
      data-theme={DEFAULT_PREFERENCES.theme}
      lang={LOCALE}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: CACHED_THEME_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
