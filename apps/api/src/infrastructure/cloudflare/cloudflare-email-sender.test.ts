import { describe, expect, it, vi } from 'vitest';

import { createCloudflareEmailSender } from './cloudflare-email-sender.ts';

const SENDER = 'noreply@rent-hub.example';

const MESSAGE = {
  subject: 'Confirme o seu endereço',
  text: 'https://rent-hub.example/verify#token=secret',
  to: 'ana@example.test',
};

describe('the Cloudflare email sender', () => {
  it('sends the text from the Rent Hub address', async () => {
    const send = vi.fn(() => Promise.resolve({ messageId: 'm-1' }));
    const logger = { error: vi.fn(), info: vi.fn() };

    await createCloudflareEmailSender({ send }, SENDER, logger).send(MESSAGE);

    expect(send).toHaveBeenCalledExactlyOnceWith({
      from: { email: SENDER, name: 'Rent Hub' },
      subject: MESSAGE.subject,
      text: MESSAGE.text,
      to: MESSAGE.to,
    });
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('logs only the error code and fails with a safe error', async () => {
    const refusal = Object.assign(new Error(`refused ${MESSAGE.to}`), {
      code: 'E_RECIPIENT_PLAN_RESTRICTED',
    });
    const logger = { error: vi.fn(), info: vi.fn() };
    const sender = createCloudflareEmailSender(
      { send: () => Promise.reject(refusal) },
      SENDER,
      logger,
    );

    const failure: unknown = await sender.send(MESSAGE).catch((e) => e);

    expect(failure).toMatchObject({
      message: 'The email could not be sent',
      name: 'EmailDeliveryError',
    });
    expect(logger.error).toHaveBeenCalledExactlyOnceWith('api.email.failed', {
      code: 'E_RECIPIENT_PLAN_RESTRICTED',
    });
  });

  it('logs an unknown code for an error without one', async () => {
    const logger = { error: vi.fn(), info: vi.fn() };
    const sender = createCloudflareEmailSender(
      { send: () => Promise.reject(new TypeError('bad message')) },
      SENDER,
      logger,
    );

    await expect(sender.send(MESSAGE)).rejects.toThrow(
      'The email could not be sent',
    );
    expect(logger.error).toHaveBeenCalledExactlyOnceWith('api.email.failed', {
      code: 'unknown',
    });
  });
});
