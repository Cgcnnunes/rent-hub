import { MESSAGES } from '@rent-hub/localization';
import type { ReactNode } from 'react';

import { PublicPage } from '../_components/public-page';

import { SignInForm } from './sign-in-form';

export default function SignInPage(): ReactNode {
  return (
    <PublicPage title={MESSAGES.signInTitle}>
      <SignInForm />
    </PublicPage>
  );
}
