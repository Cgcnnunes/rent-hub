import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// The identity and settings of the commits a test makes, kept apart from the user's own.
const TEST_GIT_SETTINGS = [
  '-c',
  'user.name=Test',
  '-c',
  'user.email=test@example.com',
  '-c',
  'commit.gpgsign=false',
];

export interface TestRepository {
  directory: string;
  git(...args: string[]): string;
}

// Creates an empty folder for a throwaway Git repository; the test removes it when done.
export function createTestRepository(prefix: string): TestRepository {
  const directory = mkdtempSync(path.join(tmpdir(), prefix));

  return {
    directory,
    git: (...args) =>
      execFileSync('git', [...TEST_GIT_SETTINGS, ...args], {
        cwd: directory,
        encoding: 'utf8',
      }).trim(),
  };
}
