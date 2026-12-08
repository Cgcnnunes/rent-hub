import { MESSAGES } from '@rent-hub/localization';
import type { ReactNode } from 'react';

import { PublicPage } from '../_components/public-page';

import { ResetPassword } from './reset-password';

export default function ResetPasswordPage(): ReactNode {
  return (
    <PublicPage title={MESSAGES.resetTitle}>
      <ResetPassword />
    </PublicPage>
  );
}
