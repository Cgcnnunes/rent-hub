import { execFileSync } from 'node:child_process';

import { createCommitlintConfig } from '@cgcnnunes/commitlint-config';

// The shared rules: feat|chore|refactor|fix|doc(RENT-xxxxx) or dep(RENT-00000), a description
// that does not start with an uppercase letter, and a scope matching the rent-xxxxx branch.
const APP_NAME = 'RENT';

// A pull request run names its branch; a hook or a rebase reads the checked-out one.
const branch =
  process.env.COMMIT_BRANCH ??
  execFileSync('git', ['symbolic-ref', '--quiet', '--short', 'HEAD'], {
    encoding: 'utf8',
  }).trim();

export default createCommitlintConfig({ appName: APP_NAME, branch });
