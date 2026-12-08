import { MESSAGES } from '@rent-hub/localization';
import type { ReactNode } from 'react';

import { PublicPage } from '../_components/public-page';

import { RegisterForm } from './register-form';

export default function RegisterPage(): ReactNode {
  return (
    <PublicPage title={MESSAGES.registerTitle}>
      <RegisterForm />
    </PublicPage>
  );
}
