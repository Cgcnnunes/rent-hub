import { MESSAGES } from '@rent-hub/localization';
import type { ReactNode } from 'react';

import { PublicPage } from '../_components/public-page';

import { VerifyEmail } from './verify-email';

export default function VerifyEmailPage(): ReactNode {
  return (
    <PublicPage title={MESSAGES.verifyTitle}>
      <VerifyEmail />
    </PublicPage>
  );
}
