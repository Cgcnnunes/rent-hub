import { MESSAGES } from '@rent-hub/localization';
import type { ReactNode } from 'react';

import { SignInForm } from './sign-in-form';

export default function SignInPage(): ReactNode {
  return (
    <main className="centered">
      <div className="panel panel--narrow">
        <p className="brand brand--plain">{MESSAGES.productName}</p>
        <h1 className="page-header__title">{MESSAGES.signInTitle}</h1>
        <SignInForm />
      </div>
    </main>
  );
}
