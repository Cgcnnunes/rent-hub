import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);

const WORKSPACE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const nxPackage = require('nx/package.json');

const NX_BIN = path.resolve(path.dirname(require.resolve('nx/package.json')), nxPackage.bin.nx);

const CASES = [
  { file: 'apps/web/app/page.tsx', projects: ['journeys', 'web'] },
  { file: 'apps/api/src/handler.ts', projects: ['api', 'journeys'] },
  { file: 'tests/journeys/e2e/landlord.spec.ts', projects: ['journeys'] },
  { file: 'services/scanner/src/clamd.ts', projects: ['scanner'] },
  {
    file: 'packages/contracts/src/index.ts',
    projects: ['api', 'contracts', 'journeys', 'localization', 'web'],
  },
  {
    file: 'packages/localization/src/index.ts',
    projects: ['api', 'journeys', 'localization', 'web'],
  },
];

// The projects Nx finds affected, sorted.
function affected(...options: string[]): string[] {
  const output = execFileSync(
    process.execPath,
    [NX_BIN, 'show', 'projects', '--affected', '--json', ...options],
    {
      cwd: WORKSPACE_ROOT,
      encoding: 'utf8',
      env: { ...process.env, NX_DAEMON: 'false' },
    },
  );

  const projects: string[] = JSON.parse(output);

  return projects.sort();
}

for (const { file, projects } of CASES) {
  test(`affected projects for ${file}`, () => {
    assert.deepEqual(affected(`--files=${file}`), projects);
  });
}

for (const { file, projects, target } of [
  { file: 'apps/web/app/page.tsx', projects: ['web'], target: 'build' },
  {
    file: 'apps/web/app/page.tsx',
    projects: ['journeys', 'web'],
    target: 'test-e2e',
  },
  {
    file: 'packages/localization/src/index.ts',
    projects: ['api', 'journeys', 'localization', 'web'],
    target: 'lint',
  },
  {
    file: 'packages/contracts/src/index.ts',
    projects: ['api', 'contracts', 'journeys', 'localization', 'web'],
    target: 'typecheck',
  },
]) {
  test(`affected ${target} targets for ${file}`, () => {
    assert.deepEqual(affected(`--with-target=${target}`, `--files=${file}`), projects);
  });
}
