import { MESSAGES } from '@rent-hub/localization';
import { EmailLinkPathEnum } from '@rent-hub/contracts';

import type { EmailMessage } from './ports.ts';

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
      link(appOrigin, EmailLinkPathEnum.VERIFY_EMAIL, token),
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
      link(appOrigin, EmailLinkPathEnum.RESET_PASSWORD, token),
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
      link(appOrigin, EmailLinkPathEnum.ACCEPT_INVITATION, token),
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
