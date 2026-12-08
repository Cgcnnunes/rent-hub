import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import type { ReactNode } from 'react';

export default function Home(): ReactNode {
  return (
    <main className="centered">
      <h1>{MESSAGES.productName}</h1>
      <p>{MESSAGES.developmentNotice}</p>
      <Link className="button button--primary" href="/sign-in">
        {MESSAGES.homeSignInLink}
      </Link>
    </main>
  );
}
