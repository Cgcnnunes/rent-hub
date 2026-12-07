import { readFileSync } from 'node:fs';

const WINDOWS_LINE_ENDING = /\r\n/g;

const UNIX_LINE_ENDING = '\n';

export function readSqlFile(file: URL): string {
  return readFileSync(file, 'utf8').replace(
    WINDOWS_LINE_ENDING,
    UNIX_LINE_ENDING,
  );
}
