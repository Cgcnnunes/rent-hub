import { describe, expect, it, vi } from 'vitest';

import { remindOfTrialEnd } from './trial-reminder.ts';

const OWNER = 'owner@example.test';

async function sentOn(day: string) {
  const emailSender = { send: vi.fn(() => Promise.resolve()) };

  await remindOfTrialEnd({
    clock: { now: () => new Date(`${day}T03:00:05Z`) },
    emailSender,
    recipient: OWNER,
  });

  return emailSender.send;
}

describe('the reminder that the Google Cloud trial ends', () => {
  it.each(['2027-02-12', '2027-02-28', '2027-03-07', '2027-03-13'])(
    'emails the owner on %s',
    async (day) => {
      expect(await sentOn(day)).toHaveBeenCalledExactlyOnceWith({
        subject: 'Rent Hub: o período experimental da Google Cloud está a terminar',
        text: expect.stringContaining('termina em: 14/03/2027.'),
        to: OWNER,
      });
    },
  );

  it.each(['2026-12-14', '2027-03-08', '2027-03-14', '2027-03-15'])(
    'sends nothing on %s',
    async (day) => {
      expect(await sentOn(day)).not.toHaveBeenCalled();
    },
  );
});
