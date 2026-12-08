import { MESSAGES } from '@rent-hub/localization';
import type { ReactNode } from 'react';

import { PublicPage } from '../_components/public-page';

import { ForgotPassword } from './forgot-password';

export default function ForgotPasswordPage(): ReactNode {
  return (
    <PublicPage title={MESSAGES.forgotTitle}>
      <ForgotPassword />
    </PublicPage>
  );
}
