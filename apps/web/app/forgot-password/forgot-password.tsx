'use client';

import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { EmailRequestForm } from '../_components/email-request-form';
import { requestPasswordReset } from '../_lib/auth-api';
import { SIGN_IN_PATH } from '../_lib/paths';

export function ForgotPassword(): ReactNode {
  return (
    <>
      <p className="panel__description">{MESSAGES.forgotDescription}</p>
      <EmailRequestForm
        doneMessage={MESSAGES.forgotDone}
        send={requestPasswordReset}
        submitLabel={MESSAGES.forgotSubmit}
      />
      <p className="form__links">
        <Link href={SIGN_IN_PATH}>{MESSAGES.signInLink}</Link>
      </p>
    </>
  );
}
