import { MESSAGES } from '@rent-hub/localization';

import type { EmailMessage } from './ports.ts';

const VERIFY_EMAIL_PATH = '/verify-email';

const RESET_PASSWORD_PATH = '/reset-password';

const ACCEPT_INVITATION_PATH = '/accept-invitation';

const TOKEN_FRAGMENT = '#token=';

const PARAGRAPH_SEPARATOR = '\n\n';

function link(appOrigin: string, path: string, token: string): string {
  return `${appOrigin}${path}${TOKEN_FRAGMENT}${encodeURIComponent(token)}`;
}

function text(...paragraphs: string[]): string {
  return paragraphs.join(PARAGRAPH_SEPARATOR);
}

export function verificationEmail(
  to: string,
  appOrigin: string,
  token: string,
): EmailMessage {
  return {
    subject: MESSAGES.emailVerificationSubject,
    text: text(
      MESSAGES.emailVerificationBody,
      link(appOrigin, VERIFY_EMAIL_PATH, token),
      MESSAGES.emailIgnoreNotice,
    ),
    to,
  };
}

export function passwordResetEmail(
  to: string,
  appOrigin: string,
  token: string,
): EmailMessage {
  return {
    subject: MESSAGES.emailPasswordResetSubject,
    text: text(
      MESSAGES.emailPasswordResetBody,
      link(appOrigin, RESET_PASSWORD_PATH, token),
      MESSAGES.emailIgnoreNotice,
    ),
    to,
  };
}

export function invitationEmail(
  to: string,
  appOrigin: string,
  token: string,
): EmailMessage {
  return {
    subject: MESSAGES.emailInvitationSubject,
    text: text(
      MESSAGES.emailInvitationBody,
      link(appOrigin, ACCEPT_INVITATION_PATH, token),
      MESSAGES.emailIgnoreNotice,
    ),
    to,
  };
}

export function accountExistsEmail(to: string): EmailMessage {
  return {
    subject: MESSAGES.emailAccountExistsSubject,
    text: MESSAGES.emailAccountExistsBody,
    to,
  };
}

export function passwordChangedEmail(to: string): EmailMessage {
  return {
    subject: MESSAGES.emailPasswordChangedSubject,
    text: MESSAGES.emailPasswordChangedBody,
    to,
  };
}
