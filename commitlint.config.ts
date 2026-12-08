import { execFileSync } from 'node:child_process';

import type { UserConfig } from '@commitlint/types';
import { RuleConfigSeverity } from '@commitlint/types';

const MAXIMUM_DESCRIPTION_LENGTH = 120;

const FEATURE_BRANCH_PATTERN = /^rent-\d{5}$/u;

const DEPENDENCY_BRANCH_PATTERN = /^dependabot\//u;

const DEPENDENCY_TYPE = 'dep';

const DEPENDENCY_SCOPE = 'RENT-00000';

const branch =
  process.env.COMMIT_BRANCH ??
  execFileSync('git', ['symbolic-ref', '--quiet', '--short', 'HEAD'], {
    encoding: 'utf8',
  }).trim();
const isDependencyBranch = DEPENDENCY_BRANCH_PATTERN.test(branch);

function scopeFor(): string | null {
  if (isDependencyBranch) return DEPENDENCY_SCOPE;

  return FEATURE_BRANCH_PATTERN.test(branch) ? branch.toUpperCase() : null;
}

const expectedScope = scopeFor();

const config: UserConfig = {
  defaultIgnores: false,
  parserPreset: {
    parserOpts: {
      headerPattern: /^([a-z]+)\((RENT-[0-9]{5})\): (.+)$/u,
      headerCorrespondence: ['type', 'scope', 'subject'],
    },
  },
  plugins: [
    {
      rules: {
        'branch-scope': ({ scope }) => [
          Boolean(expectedScope && scope === expectedScope),
          expectedScope
            ? `scope must match the feature branch: ${expectedScope}`
            : 'feature branch must have the format rent-xxxxx',
        ],
        'dependency-type': ({ type }) => [
          !type || (type === DEPENDENCY_TYPE) === isDependencyBranch,
          isDependencyBranch
            ? `type must be ${DEPENDENCY_TYPE} on a Dependabot branch`
            : `type ${DEPENDENCY_TYPE} is reserved for Dependabot branches`,
        ],
        'description-lowercase': ({ subject }) => {
          if (!subject) return [true];
          return [
            subject === subject.toLowerCase(),
            'description must be lowercase',
          ];
        },
        'description-not-blank': ({ subject }) => [
          !subject || Boolean(subject.trim()),
          'description must not be blank',
        ],
        'description-length': ({ subject }) => {
          if (!subject) return [true];
          return [
            [...subject].length <= MAXIMUM_DESCRIPTION_LENGTH,
            `description must not exceed ${MAXIMUM_DESCRIPTION_LENGTH} characters`,
          ];
        },
      },
    },
  ],
  rules: {
    'branch-scope': [RuleConfigSeverity.Error, 'always'],
    'dependency-type': [RuleConfigSeverity.Error, 'always'],
    'description-length': [RuleConfigSeverity.Error, 'always'],
    'description-lowercase': [RuleConfigSeverity.Error, 'always'],
    'description-not-blank': [RuleConfigSeverity.Error, 'always'],
    'scope-empty': [RuleConfigSeverity.Error, 'never'],
    'subject-empty': [RuleConfigSeverity.Error, 'never'],
    'type-empty': [RuleConfigSeverity.Error, 'never'],
    'type-enum': [
      RuleConfigSeverity.Error,
      'always',
      ['feat', 'chore', 'refactor', 'fix', 'doc', DEPENDENCY_TYPE],
    ],
  },
};

export default config;
