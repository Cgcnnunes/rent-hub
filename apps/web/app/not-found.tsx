import { messages } from '@rent-hub/localization';
import Link from 'next/link';
import type { ReactNode } from 'react';

export default function NotFound(): ReactNode {
  return (
    <main>
      <h1>{messages.notFoundTitle}</h1>
      <Link href="/">{messages.notFoundHomeLink}</Link>
    </main>
  );
}
