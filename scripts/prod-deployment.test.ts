import assert from 'node:assert/strict';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import {
  SAFE_FOR_EARLIER_VERSIONS,
  appsToDeploy,
  checkRollback,
  checkSelection,
  migrationsCompatibility,
} from './prod-deployment.ts';
import type { ReleaseState } from './prod-deployment.ts';
import { createTestRepository } from './test-repository.ts';

const RELEASES: ReleaseState[] = [
  { tag: 'v0.3.0', prerelease: true, draft: false },
  { tag: 'v0.2.0', prerelease: false, draft: false },
  { tag: 'v0.1.1', prerelease: true, draft: false },
  { tag: 'v0.1.0', prerelease: false, draft: false },
];

function select(
  operation: string,
  refName: string,
  refType = 'tag',
  releases = RELEASES,
): string[] {
  return checkSelection({ operation, refType, refName, releases });
}

test('accepts a TEST-verified version that PROD has not received', () => {
  assert.deepEqual(select('release', 'v0.3.0'), []);
});

test('rejects main, other branches, and tags that are not versions', () => {
  assert.match(select('release', 'main', 'branch')[0], /not from "main"/u);

  assert.match(select('release', 'rent-00029', 'branch')[0], /Branches/u);

  assert.match(select('release', 'v0.3.0', 'branch')[0], /version tag/u);

  assert.match(select('rollback', 'nightly')[0], /version tag/u);
});

test('rejects a version without a TEST pre-release', () => {
  assert.match(select('release', 'v0.4.0')[0], /no TEST pre-release/u);

  assert.match(
    select('release', 'v0.4.0', 'tag', [{ tag: 'v0.4.0', prerelease: true, draft: true }])[0],
    /no TEST pre-release/u,
  );
});

test('rejects releasing a version that already succeeded in PROD', () => {
  assert.match(
    select('release', 'v0.2.0')[0],
    /already deployed successfully to PROD.*choose rollback/u,
  );
});

test('keeps a failed release retryable', () => {
  // A failed attempt promotes nothing, so the version is still a pre-release.
  assert.deepEqual(select('release', 'v0.3.0'), []);

  // The retry deploys only the app that the failed attempt did not reach.
  assert.deepEqual(
    appsToDeploy({
      operation: 'release',
      apps: ['api', 'web'],
      live: { api: 'new', web: 'old' },
      target: 'new',
      affectedSince: () => ['api', 'web'],
    }),
    ['web'],
  );
});

test('rejects releasing a pre-release older than the released version', () => {
  assert.match(
    select('release', 'v0.1.1')[0],
    /v0\.2\.0 is already released to PROD and is newer than v0\.1\.1/u,
  );
});

test('allows a rollback only to a version that succeeded in PROD', () => {
  assert.deepEqual(select('rollback', 'v0.1.0'), []);

  assert.match(select('rollback', 'v0.1.1')[0], /never deployed successfully to PROD/u);
});

test('rejects an unknown operation', () => {
  assert.match(select('promote', 'v0.3.0')[0], /Unknown operation/u);
});

test('stops a rollback when PROD already runs the version', () => {
  assert.match(
    checkRollback('aaa', { api: 'aaa', web: 'aaa' }, 'same')[0],
    /already runs this version/u,
  );
});

test('stops a rollback when the database migrations differ or are unknown', () => {
  const live = { api: 'bbb', web: 'bbb' };

  assert.deepEqual(checkRollback('aaa', live, 'same'), []);

  assert.deepEqual(checkRollback('aaa', live, 'added'), []);

  assert.match(checkRollback('aaa', live, 'different')[0], /migrations/u);

  assert.match(checkRollback('aaa', live, 'unknown')[0], /Cannot tell/u);
});

test('deploys only apps that differ from what PROD runs', () => {
  const affectedSince = (commit: string): string[] =>
    commit === 'old-web-only' ? ['web'] : ['api', 'web'];

  assert.deepEqual(
    appsToDeploy({
      operation: 'release',
      apps: ['api', 'web'],
      live: { api: 'old-web-only', web: 'old-web-only' },
      target: 'new',
      affectedSince,
    }),
    ['web'],
  );

  assert.deepEqual(
    appsToDeploy({
      operation: 'release',
      apps: ['api', 'web'],
      live: { api: null, web: 'new' },
      target: 'new',
      affectedSince,
    }),
    ['api'],
  );

  assert.deepEqual(
    appsToDeploy({
      operation: 'release',
      apps: ['api', 'web'],
      live: { api: 'new', web: 'new' },
      target: 'new',
      affectedSince,
    }),
    [],
  );
});

test('a rollback deploys every app that does not run the version already', () => {
  // What Nx answers when the version PROD runs is newer than the target.
  const affectedSince = (): string[] => [];

  const rollback = (live: Record<string, string>): string[] =>
    appsToDeploy({
      operation: 'rollback',
      apps: ['api', 'web'],
      live,
      target: 'old',
      affectedSince,
    });

  assert.deepEqual(rollback({ api: 'new', web: 'new' }), ['api', 'web']);

  // The retry of a rollback that reached only the API.
  assert.deepEqual(rollback({ api: 'old', web: 'new' }), ['web']);
});

test('compares database migrations between two commits', () => {
  const { directory: repository, git } = createTestRepository('prod-deployment-');

  const commit = (file: string, content: string): string => {
    mkdirSync(path.dirname(path.join(repository, file)), { recursive: true });

    writeFileSync(path.join(repository, file), content);

    git('add', '.');

    git('commit', '--quiet', '-m', file);

    return git('rev-parse', 'HEAD');
  };

  try {
    git('init', '--quiet');

    const first = commit('apps/api/migrations/0001.sql', 'one');

    const second = commit('apps/web/page.txt', 'page');

    const third = commit('apps/api/migrations/0002.sql', 'two');

    assert.equal(migrationsCompatibility(second, first, repository), 'same');

    assert.equal(migrationsCompatibility(third, first, repository), 'different');

    const fourth = commit('apps/api/migrations/0003.sql', `${SAFE_FOR_EARLIER_VERSIONS}\nthree`);

    assert.equal(migrationsCompatibility(fourth, third, repository), 'added');

    // One migration in between does not say that earlier versions keep working.
    assert.equal(migrationsCompatibility(fourth, first, repository), 'different');

    // The running version lacks a migration of the target.
    assert.equal(migrationsCompatibility(third, fourth, repository), 'different');

    const changed = commit('apps/api/migrations/0001.sql', `${SAFE_FOR_EARLIER_VERSIONS}\nedited`);

    assert.equal(migrationsCompatibility(changed, fourth, repository), 'different');

    assert.equal(migrationsCompatibility(null, first, repository), 'unknown');

    assert.equal(migrationsCompatibility('0000000', first, repository), 'unknown');
  } finally {
    rmSync(repository, { recursive: true, force: true });
  }
});
