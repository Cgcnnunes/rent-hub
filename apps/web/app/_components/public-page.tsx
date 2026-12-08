import { MESSAGES } from '@rent-hub/localization';
import type { ReactNode } from 'react';

export function PublicPage({
  children,
  title,
}: {
  children: ReactNode;
  title: string;
}): ReactNode {
  return (
    <main className="centered">
      <div className="panel panel--narrow">
        <p className="brand brand--plain">{MESSAGES.productName}</p>
        <h1 className="page-header__title">{title}</h1>
        {children}
      </div>
    </main>
  );
}
