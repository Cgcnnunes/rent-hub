import { describe, expect, it, vi } from 'vitest';

import { UsageMeasureEnum } from '../../domain/index.ts';
import type { EmailMessage } from '../auth/index.ts';
import type { UsageReading } from '../../domain/index.ts';

import {
  USAGE_CHECKED_EVENT,
  USAGE_CHECK_FAILED_EVENT,
  checkUsage,
  previousUtcDay,
} from './usage-check.ts';

const OWNER = 'owner@example.test';

// Shortly after the scheduled run at 03:00 UTC.
const NOW = new Date('2026-12-11T03:00:05Z');

const QUIET_DAY: UsageReading[] = [
  { measure: UsageMeasureEnum.WORKER_REQUESTS, subject: null, used: 271 },
  { measure: UsageMeasureEnum.D1_ROWS_READ, subject: null, used: 8_419 },
];

const BUSY_DAY: UsageReading[] = [
  { measure: UsageMeasureEnum.WORKER_REQUESTS, subject: null, used: 93_500 },
  { measure: UsageMeasureEnum.D1_ROWS_WRITTEN, subject: null, used: 71_000 },
  {
    measure: UsageMeasureEnum.D1_DATABASE_SIZE,
    subject: 'fee6341b',
    used: 1_000,
  },
];

function dependencies(readings: () => Promise<UsageReading[]>) {
  return {
    clock: { now: () => NOW },
    emailSender: {
      send: vi.fn<(message: EmailMessage) => Promise<void>>(() => Promise.resolve()),
    },
    logger: { error: vi.fn(), info: vi.fn() },
    recipient: OWNER,
    source: { readDay: vi.fn(readings) },
  };
}

describe('the usage check', () => {
  it('reads the previous UTC day, the last complete one', () => {
    expect(previousUtcDay(NOW)).toBe('2026-12-10');
    expect(previousUtcDay(new Date('2026-01-01T00:30:00Z'))).toBe('2025-12-31');
  });

  it('sends nothing on a quiet day and logs the check', async () => {
    const quiet = dependencies(() => Promise.resolve(QUIET_DAY));

    await expect(checkUsage(quiet)).resolves.toEqual([]);

    expect(quiet.source.readDay).toHaveBeenCalledExactlyOnceWith('2026-12-10');
    expect(quiet.emailSender.send).not.toHaveBeenCalled();
    expect(quiet.logger.info).toHaveBeenCalledExactlyOnceWith(USAGE_CHECKED_EVENT, { warnings: 0 });
  });

  it('emails the owner once, listing every measure near its allowance', async () => {
    const busy = dependencies(() => Promise.resolve(BUSY_DAY));

    await checkUsage(busy);

    expect(busy.emailSender.send).toHaveBeenCalledExactlyOnceWith({
      subject: 'Rent Hub: utilização perto do limite gratuito',
      text: [
        'A conta Cloudflare do Rent Hub está perto dos limites gratuitos. Valores do dia indicado, em UTC:',
        [
          '2026-12-10',
          '- Pedidos aos Workers: 93 500 de 100 000 (93%), crítico',
          '- Linhas escritas nas bases de dados: 71 000 de 100 000 (71%), aviso',
        ].join('\n'),
        'Os limites diários recomeçam às 00:00 UTC. Se o aviso se repetir, veja a utilização no painel da Cloudflare antes que os pedidos comecem a falhar.',
      ].join('\n\n'),
      to: OWNER,
    });
    expect(busy.logger.info).toHaveBeenCalledExactlyOnceWith(USAGE_CHECKED_EVENT, { warnings: 2 });
  });

  it('shows a database size in megabytes with its database', async () => {
    const full = dependencies(() =>
      Promise.resolve([
        {
          measure: UsageMeasureEnum.D1_DATABASE_SIZE,
          subject: 'fee6341b',
          used: 455_400_000,
        },
      ]),
    );

    await checkUsage(full);

    expect(full.emailSender.send.mock.calls[0]?.[0]?.text).toContain(
      '- Tamanho da base de dados fee6341b: 455 MB de 500 MB (91%), crítico',
    );
  });

  it('says that files are billed above their allowance instead of refused', async () => {
    const filling = dependencies(() =>
      Promise.resolve([
        { measure: UsageMeasureEnum.FILE_STORAGE, subject: null, used: 7_000_000_000 },
      ]),
    );

    await checkUsage(filling);

    const text = filling.emailSender.send.mock.calls[0]?.[0]?.text;

    expect(text).toContain('- Espaço dos documentos: 7000 MB de 10\u00a0000 MB (70%), aviso');
    expect(text).toContain('a Cloudflare cobra o que passar');
    expect(text).not.toContain('Os limites diários recomeçam');
  });

  it('logs a failed read by its error name only and fails the run', async () => {
    const failure = new Error('token rejected');

    failure.name = 'UsageReadError';

    const broken = dependencies(() => Promise.reject(failure));

    await expect(checkUsage(broken)).rejects.toBe(failure);

    expect(broken.emailSender.send).not.toHaveBeenCalled();
    expect(broken.logger.error).toHaveBeenCalledExactlyOnceWith(USAGE_CHECK_FAILED_EVENT, {
      error: 'UsageReadError',
    });
  });
});
