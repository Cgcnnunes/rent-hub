import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import type { EmailSender } from '../../application/auth/ports.ts';

import { PRIVATE_DIRECTORY_MODE, PRIVATE_FILE_MODE } from './file-modes.ts';

const FILE_EXTENSION = '.txt';

const UNSAFE_NAME_PATTERN = /[^0-9A-Za-z]/g;

const NAME_SEPARATOR = '-';

export function createLocalEmailSender(directory: string): EmailSender {
  return {
    send(message) {
      mkdirSync(directory, { mode: PRIVATE_DIRECTORY_MODE, recursive: true });

      const stamp = new Date()
        .toISOString()
        .replace(UNSAFE_NAME_PATTERN, NAME_SEPARATOR);

      writeFileSync(
        path.join(
          directory,
          `${stamp}${NAME_SEPARATOR}${randomUUID()}${FILE_EXTENSION}`,
        ),
        `To: ${message.to}\nSubject: ${message.subject}\n\n${message.text}\n`,
        { flag: 'wx', mode: PRIVATE_FILE_MODE },
      );

      return Promise.resolve();
    },
  };
}
