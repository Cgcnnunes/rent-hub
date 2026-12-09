'use client';

import { MESSAGES } from '@rent-hub/localization';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { EmailRequestForm } from '../_components';
import { PagePathEnum, requestPasswordReset } from '../_lib';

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
        <Link href={PagePathEnum.SIGN_IN}>{MESSAGES.signInLink}</Link>
      </p>
    </>
  );
}
