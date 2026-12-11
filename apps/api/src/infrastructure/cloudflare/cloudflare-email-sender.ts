import type { EmailSender } from '../../application/auth/index.ts';
import type { Logger } from '../../application/index.ts';
import { EMAIL_FAILED_EVENT } from '../../index.ts';

/** The part of Cloudflare's `send_email` binding the API uses. */
export interface SendEmailBinding {
  send(message: {
    from: { email: string; name: string };
    subject: string;
    text: string;
    to: string;
  }): Promise<unknown>;
}

// The name recipients see beside the sender address.
const SENDER_NAME = 'Rent Hub';

const ERROR_CODE_FIELD = 'code';

// Cloudflare's errors carry a code such as E_RECIPIENT_PLAN_RESTRICTED; a malformed message has none.
const UNKNOWN_CODE = 'unknown';

const EMAIL_DELIVERY_ERROR = 'EmailDeliveryError';

const EMAIL_DELIVERY_MESSAGE = 'The email could not be sent';

function codeOf(error: unknown): string {
  if (
    typeof error === 'object' &&
    error !== null &&
    ERROR_CODE_FIELD in error &&
    typeof error.code === 'string'
  ) {
    return error.code;
  }

  return UNKNOWN_CODE;
}

/**
 * Sends emails through Cloudflare Email Service. A failure is logged with Cloudflare's error code
 * only, never the address or the text, and fails the request that sent the email, nothing else.
 */
export function createCloudflareEmailSender(
  binding: SendEmailBinding,
  senderAddress: string,
  logger: Logger,
): EmailSender {
  return {
    async send(message) {
      try {
        await binding.send({
          from: { email: senderAddress, name: SENDER_NAME },
          subject: message.subject,
          text: message.text,
          to: message.to,
        });
      } catch (error) {
        logger.error(EMAIL_FAILED_EVENT, { [ERROR_CODE_FIELD]: codeOf(error) });

        const failure = new Error(EMAIL_DELIVERY_MESSAGE);

        failure.name = EMAIL_DELIVERY_ERROR;

        throw failure;
      }
    },
  };
}
