import assert from 'node:assert/strict';
import { test } from 'node:test';

import { affectedProjects, allProjects, splitProjects } from './ci-projects.ts';

test('selects every project when there is no earlier deployment', () => {
  const selected = allProjects();

  assert.deepEqual(selected.apps.map((app) => app.name).sort(), ['api', 'web']);

  assert.deepEqual(selected.packages.sort(), ['contracts', 'journeys', 'localization', 'scanner']);

  assert.deepEqual(selected.browser.sort(), ['journeys', 'web']);
});

test('separates affected apps and packages, including unconsumed packages', () => {
  assert.deepEqual(
    splitProjects([
      { name: 'web', root: 'apps/web', targets: { 'test-e2e': {} } },
      { name: 'api', root: 'apps/api', targets: { test: {} } },
      { name: 'localization', root: 'packages/localization', targets: {} },
      { name: 'orphan', root: 'packages/orphan', targets: {} },
      {
        name: 'journeys',
        root: 'tests/journeys',
        targets: { 'test-e2e': {} },
      },
    ]),
    {
      apps: [
        { name: 'web', browser: true },
        { name: 'api', browser: false },
      ],
      browser: ['web', 'journeys'],
      packages: ['localization', 'orphan', 'journeys'],
    },
  );
});

test('handles no affected projects', () => {
  assert.deepEqual(splitProjects([]), { apps: [], browser: [], packages: [] });
});

for (const { file, apps, browser, packages } of [
  {
    file: 'apps/web/app/page.tsx',
    apps: ['web'],
    browser: ['journeys', 'web'],
    packages: ['journeys'],
  },
  {
    file: 'apps/api/src/handler.ts',
    apps: ['api'],
    browser: ['journeys'],
    packages: ['journeys'],
  },
  {
    file: 'tests/journeys/e2e/landlord.spec.ts',
    apps: [],
    browser: ['journeys'],
    packages: ['journeys'],
  },
  {
    file: 'packages/localization/src/index.ts',
    apps: ['api', 'web'],
    browser: ['journeys', 'web'],
    packages: ['journeys', 'localization'],
  },
  {
    file: 'packages/contracts/src/index.ts',
    apps: ['api', 'web'],
    browser: ['journeys', 'web'],
    packages: ['contracts', 'journeys', 'localization'],
  },
  {
    file: 'eslint.config.mjs',
    apps: ['api', 'web'],
    browser: ['journeys', 'web'],
    packages: ['contracts', 'journeys', 'localization', 'scanner'],
  },
  // The scanner does not run on Cloudflare, so it is never in the list of apps to deploy.
  { file: 'services/scanner/Dockerfile', apps: [], browser: [], packages: ['scanner'] },
  { file: 'README.md', apps: [], browser: [], packages: [] },
]) {
  test(`selects the correct CI jobs for ${file}`, () => {
    const selected = affectedProjects([`--files=${file}`]);

    assert.deepEqual(selected.apps.map((app) => app.name).sort(), apps);

    assert.deepEqual(selected.browser.sort(), browser);

    assert.deepEqual(selected.packages.sort(), packages);
  });
}
