import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { PagePathEnum } from '../_lib';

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

// Says the step is done and offers to sign in.
export function DoneSignIn({ message }: { message: string }): ReactNode {
  return (
    <>
      <p className="notice" role="status">
        {message}
      </p>
      <p className="form__links">
        <Link className="button button--primary" href={PagePathEnum.SIGN_IN}>
          {MESSAGES.signInLink}
        </Link>
      </p>
    </>
  );
}
