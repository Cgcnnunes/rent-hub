import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import type { ReactNode } from 'react';

export default function NotFound(): ReactNode {
  return (
    <main>
      <h1>{MESSAGES.notFoundTitle}</h1>
      <Link href="/">{MESSAGES.notFoundHomeLink}</Link>
    </main>
  );
}
