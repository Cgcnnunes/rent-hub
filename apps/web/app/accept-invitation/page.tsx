import { MESSAGES } from '@rent-hub/localization';
import type { ReactNode } from 'react';

import { PublicPage } from '../_components/public-page';

import { AcceptInvitation } from './accept-invitation';

export default function AcceptInvitationPage(): ReactNode {
  return (
    <PublicPage title={MESSAGES.acceptTitle}>
      <AcceptInvitation />
    </PublicPage>
  );
}
