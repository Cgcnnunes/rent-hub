import { MESSAGES } from '@rent-hub/localization';
import type { ReactNode } from 'react';

export default function Home(): ReactNode {
  return (
    <main>
      <h1>{MESSAGES.productName}</h1>
      <p>{MESSAGES.developmentNotice}</p>
    </main>
  );
}
