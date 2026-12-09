import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);

const WORKSPACE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);

const nxPackage = require('nx/package.json');

const NX_BIN = path.resolve(
  path.dirname(require.resolve('nx/package.json')),
  nxPackage.bin.nx,
);

const CASES = [
  { file: 'apps/web/app/page.tsx', projects: ['web'] },
  { file: 'apps/api/src/handler.ts', projects: ['api'] },
  {
    file: 'packages/contracts/src/index.ts',
    projects: ['api', 'contracts', 'localization', 'web'],
  },
  {
    file: 'packages/localization/src/index.ts',
    projects: ['api', 'localization', 'web'],
  },
];

for (const { file, projects } of CASES) {
  test(`affected projects for ${file}`, () => {
    const output = execFileSync(
      process.execPath,
      [NX_BIN, 'show', 'projects', '--affected', '--json', `--files=${file}`],
      {
        cwd: WORKSPACE_ROOT,
        encoding: 'utf8',
        env: { ...process.env, NX_DAEMON: 'false' },
      },
    );

    assert.deepEqual(JSON.parse(output).sort(), projects);
  });
}

for (const { file, projects, target } of [
  { file: 'apps/web/app/page.tsx', projects: ['web'], target: 'build' },
  { file: 'apps/web/app/page.tsx', projects: ['web'], target: 'test-e2e' },
  {
    file: 'packages/localization/src/index.ts',
    projects: ['api', 'localization', 'web'],
    target: 'lint',
  },
  {
    file: 'packages/contracts/src/index.ts',
    projects: ['api', 'contracts', 'localization', 'web'],
    target: 'typecheck',
  },
]) {
  test(`affected ${target} targets for ${file}`, () => {
    const output = execFileSync(
      process.execPath,
      [
        NX_BIN,
        'show',
        'projects',
        '--affected',
        '--json',
        `--with-target=${target}`,
        `--files=${file}`,
      ],
      {
        cwd: WORKSPACE_ROOT,
        encoding: 'utf8',
        env: { ...process.env, NX_DAEMON: 'false' },
      },
    );

    assert.deepEqual(JSON.parse(output).sort(), projects);
  });
}
