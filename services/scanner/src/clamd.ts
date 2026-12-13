import type { Duplex } from 'node:stream';

/** What ClamAV said about a file. `incomplete` is a file too deep or too large to check fully. */
export const VerdictEnum = {
  CLEAN: 'clean',
  INCOMPLETE: 'incomplete',
  INFECTED: 'infected',
} as const;

export type Verdict = (typeof VerdictEnum)[keyof typeof VerdictEnum];

export interface ScanResult {
  /** The name of the signature that matched; null when none did. */
  signature: string | null;
  verdict: Verdict;
}

export interface Clamd {
  ping(): Promise<boolean>;

  scan(content: Uint8Array): Promise<ScanResult>;

  /** When the loaded signatures were published. */
  signaturesDate(): Promise<Date>;
}

// The commands of the clamd protocol: a "z" prefix, and a zero byte that ends each message.
const CommandEnum = {
  INSTREAM: 'zINSTREAM\0',
  PING: 'zPING\0',
  VERSION: 'zVERSION\0',
} as const;

const END_OF_MESSAGE = '\0';

const PONG = 'PONG';

// A stream is sent as chunks, each after its length in four bytes; a length of zero ends it.
const LENGTH_BYTES = 4;

const CHUNK_BYTES = 65_536;

const CLEAN_REPLY = 'stream: OK';

const FOUND_PATTERN = /^stream: (\S+) FOUND$/;

const LIMITS_PREFIX = 'Heuristics.Limits.Exceeded';

// For example "ClamAV 1.5.5/27850/Sun Dec 13 08:25:16 2026".
const VERSION_SEPARATOR = '/';

const VERSION_PARTS = 3;

const REPLY_TIMEOUT_MESSAGE = 'clamd did not answer in time';

const UNEXPECTED_REPLY_MESSAGE = 'clamd gave an unexpected reply';

function* messages(content: Uint8Array): Generator<Uint8Array> {
  for (let start = 0; start < content.byteLength; start += CHUNK_BYTES) {
    const chunk = content.subarray(start, start + CHUNK_BYTES);

    const length = Buffer.alloc(LENGTH_BYTES);

    length.writeUInt32BE(chunk.byteLength);

    yield length;

    yield chunk;
  }

  yield Buffer.alloc(LENGTH_BYTES);
}

/** Reads a scan reply; anything but a clear answer is an error, so it can never pass as clean. */
export function parseScanReply(reply: string): ScanResult {
  if (reply === CLEAN_REPLY) return { signature: null, verdict: VerdictEnum.CLEAN };

  const signature = FOUND_PATTERN.exec(reply)?.[1];

  if (signature === undefined) throw new Error(UNEXPECTED_REPLY_MESSAGE);

  return {
    signature,
    verdict: signature.startsWith(LIMITS_PREFIX) ? VerdictEnum.INCOMPLETE : VerdictEnum.INFECTED,
  };
}

export function parseSignaturesDate(reply: string): Date {
  const parts = reply.split(VERSION_SEPARATOR);

  const date = new Date(`${parts[VERSION_PARTS - 1] ?? ''} UTC`);

  if (parts.length !== VERSION_PARTS || Number.isNaN(date.getTime())) {
    throw new Error(UNEXPECTED_REPLY_MESSAGE);
  }

  return date;
}

/** Talks to a clamd process, with a new connection for each command. */
export function createClamd(connect: () => Duplex, timeoutMilliseconds: number): Clamd {
  function ask(command: string, content?: Uint8Array): Promise<string> {
    return new Promise((resolve, reject) => {
      const connection = connect();

      const reply: Buffer[] = [];

      const finish = (settle: () => void): void => {
        clearTimeout(timer);

        connection.destroy();

        settle();
      };

      const timer = setTimeout(() => {
        finish(() => reject(new Error(REPLY_TIMEOUT_MESSAGE)));
      }, timeoutMilliseconds);

      connection.on('error', (error) => finish(() => reject(error)));

      connection.on('data', (data: Buffer) => {
        reply.push(data);

        const text = Buffer.concat(reply).toString('utf8');

        const end = text.indexOf(END_OF_MESSAGE);

        if (end >= 0) finish(() => resolve(text.slice(0, end).trim()));
      });

      connection.on('end', () => finish(() => reject(new Error(UNEXPECTED_REPLY_MESSAGE))));

      connection.write(command);

      if (content) {
        for (const message of messages(content)) connection.write(message);
      }
    });
  }

  return {
    async ping() {
      try {
        return (await ask(CommandEnum.PING)) === PONG;
      } catch {
        return false;
      }
    },

    async scan(content) {
      return parseScanReply(await ask(CommandEnum.INSTREAM, content));
    },

    async signaturesDate() {
      return parseSignaturesDate(await ask(CommandEnum.VERSION));
    },
  };
}
