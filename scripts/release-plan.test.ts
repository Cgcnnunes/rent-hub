import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import {
  highestReleaseType,
  isIncluded,
  latestTag,
  nextVersion,
  parseVersion,
  renderNotes,
  selectedReleaseType,
} from './release-plan.ts';

const BODY = `## Release type

- [ ] Major
- [x] Minor
- [ ] Patch
`;

test('finds the highest version among release tags', () => {
  assert.equal(
    latestTag(['v0.9.0', 'v0.10.1', 'v0.10.0', 'draft', '']),
    'v0.10.1',
  );

  assert.equal(latestTag(['v1.2', 'release-1.0.0']), null);

  assert.equal(latestTag([]), null);
});

test('reads exactly one selected release type', () => {
  assert.equal(selectedReleaseType(BODY), 'Minor');

  assert.equal(selectedReleaseType('- [X] patch'), 'Patch');

  assert.equal(
    selectedReleaseType(BODY.replace('[ ] Major', '[x] Major')),
    null,
  );

  assert.equal(selectedReleaseType('No selection'), null);

  assert.equal(selectedReleaseType(null), null);
});

test('applies the highest release type once', () => {
  assert.equal(highestReleaseType(['Patch', 'Minor', 'Patch']), 'Minor');

  assert.equal(highestReleaseType(['Minor', 'Major']), 'Major');

  assert.equal(highestReleaseType([]), 'Patch');
});

test('calculates the next version', () => {
  const current = parseVersion('v1.2.3');

  assert.deepEqual(nextVersion(current, 'Major'), {
    major: 2,
    minor: 0,
    patch: 0,
  });

  assert.deepEqual(nextVersion(current, 'Minor'), {
    major: 1,
    minor: 3,
    patch: 0,
  });

  assert.deepEqual(nextVersion(current, 'Patch'), {
    major: 1,
    minor: 2,
    patch: 4,
  });

  assert.deepEqual(nextVersion(null, 'Minor'), {
    major: 0,
    minor: 1,
    patch: 0,
  });
});

test('lists every change with its release type', () => {
  const notes = renderNotes({
    tag: 'v0.2.0',
    previousTag: 'v0.1.0',
    commit: 'abcdef1234567890',
    releaseType: 'Minor',
    deployed: ['api', 'web'],
    changes: [
      {
        commit: '1111111aaaa',
        subject: 'feat(RENT-00030): add something',
        pullRequest: 70,
        releaseType: 'Minor',
        selected: true,
      },
      {
        commit: '2222222bbbb',
        subject: 'direct change',
        pullRequest: null,
        releaseType: 'Patch',
        selected: false,
      },
    ],
  });

  assert.match(
    notes,
    /^TEST pre-release v0\.2\.0 of commit `abcdef1234567890`\./u,
  );

  assert.match(notes, /- Previous version: v0\.1\.0\./u);

  assert.match(notes, /- Deployed to TEST: api, web\./u);

  assert.match(notes, /- #70 feat\(RENT-00030\): add something — Minor\n/u);

  assert.match(
    notes,
    /- `2222222` direct change — Patch \(no single release type found\)\n/u,
  );
});

test('states when there is no previous version and no app changed', () => {
  const notes = renderNotes({
    tag: 'v0.0.1',
    previousTag: null,
    commit: 'abc',
    releaseType: 'Patch',
    deployed: [],
    changes: [],
  });

  assert.match(notes, /- Previous version: none\./u);

  assert.match(notes, /- Deployed to TEST: no app changed\./u);

  assert.match(notes, /- None\./u);
});

test('detects a commit that a release tag already contains', () => {
  const repository = mkdtempSync(path.join(tmpdir(), 'release-plan-'));

  const git = (...args: string[]): string =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.com',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      { cwd: repository, encoding: 'utf8' },
    ).trim();

  try {
    git('init', '--quiet');

    git('commit', '--quiet', '--allow-empty', '-m', 'first');

    const first = git('rev-parse', 'HEAD');

    git('commit', '--quiet', '--allow-empty', '-m', 'second');

    git('tag', 'v0.1.0');

    git('commit', '--quiet', '--allow-empty', '-m', 'third');

    const third = git('rev-parse', 'HEAD');

    assert.equal(isIncluded(first, 'v0.1.0', repository), true);

    assert.equal(isIncluded(third, 'v0.1.0', repository), false);

    assert.throws(
      () => isIncluded(third, 'v9.9.9', repository),
      /Cannot compare/u,
    );
  } finally {
    rmSync(repository, { recursive: true, force: true });
  }
});
