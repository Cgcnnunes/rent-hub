import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const BRANCH_PATTERN = /^refs\/heads\/rent-\d{5}$/u;

const BRANCH_REF_PREFIX = 'refs/heads/';

const BRANCH_RESULT = 'branch';

const DELETED_SHA_PATTERN = /^0+$/u;

const INVALID_PUSH_MESSAGE =
  'Push only the current rent-xxxxx feature branch to a rent-xxxxx branch.';

export function validatePushDestination(remoteRef: string): void {
  if (!BRANCH_PATTERN.test(remoteRef)) {
    throw new Error(INVALID_PUSH_MESSAGE);
  }
}

export function validatePushRef(
  localRef: string,
  remoteRef: string,
  current: string,
): void {
  validatePushDestination(remoteRef);

  if (!BRANCH_PATTERN.test(localRef) || localRef !== current) {
    throw new Error(INVALID_PUSH_MESSAGE);
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const refs = readFileSync(0, 'utf8').trim().split('\n').filter(Boolean);

  let hasBranch = false;

  for (const ref of refs) {
    const [localRef, localSha, remoteRef] = ref.trim().split(/\s+/u);

    if (!localRef || !localSha || !remoteRef)
      throw new Error('Invalid push ref input.');

    if (!remoteRef.startsWith(BRANCH_REF_PREFIX)) continue;

    validatePushDestination(remoteRef);

    const current = execFileSync('git', ['symbolic-ref', '-q', 'HEAD'], {
      encoding: 'utf8',
    }).trim();

    validatePushRef(localRef, remoteRef, current);

    if (!DELETED_SHA_PATTERN.test(localSha)) hasBranch = true;
  }

  if (hasBranch) console.log(BRANCH_RESULT);
}
