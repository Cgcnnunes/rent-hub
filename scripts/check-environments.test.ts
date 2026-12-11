import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';

import { checkFile, findProblems } from './check-environments.ts';

function environment(name: string, id: string): Record<string, unknown> {
  return {
    d1_databases: [
      { binding: 'DB', database_id: id, database_name: `rent-hub-${name}` },
    ],
    r2_buckets: [
      {
        binding: 'FILES',
        bucket_name: `rent-hub-files-${name}`,
        jurisdiction: 'eu',
      },
    ],
    routes: [{ custom_domain: true, pattern: `api.${name}.example.com` }],
    services: [{ binding: 'API', service: `rent-hub-api-${name}` }],
    vars: { RENT_HUB_ENV: name },
  };
}

function valid(): {
  env: Record<string, Record<string, unknown>>;
  [key: string]: unknown;
} {
  return {
    compatibility_date: '2026-07-30',
    env: {
      prod: environment('prod', 'id-b'),
      test: environment('test', 'id-a'),
    },
    main: 'src/worker.ts',
    name: 'rent-hub-api',
  };
}

test('accepts separate TEST and PROD resources', () => {
  assert.deepEqual(findProblems(valid()), []);
});

test('accepts a configuration without environments or resources', () => {
  assert.deepEqual(
    findProblems({
      assets: { directory: './out' },
      compatibility_date: '2026-07-30',
      name: 'rent-hub-web',
    }),
    [],
  );
});

test('rejects resources and variables at the top level', () => {
  const problems = findProblems({
    ...valid(),
    d1_databases: [],
    vars: { RENT_HUB_ENV: 'prod' },
  });

  assert.equal(problems.length, 2);

  assert.match(problems[0], /"d1_databases" is not allowed at the top level/u);

  assert.match(problems[1], /"vars" is not allowed at the top level/u);
});

test('rejects an environment other than test or prod', () => {
  const config = valid();

  config.env.staging = environment('staging', 'id-c');

  assert.deepEqual(findProblems(config), [
    'Unknown environment "staging"; use test or prod.',
  ]);
});

test('rejects a missing or mismatched environment variable', () => {
  const config = valid();

  config.env.test.vars = { RENT_HUB_ENV: 'prod' };

  delete config.env.prod.vars;

  assert.deepEqual(findProblems(config), [
    'env.prod.vars.RENT_HUB_ENV must be "prod".',
    'env.test.vars.RENT_HUB_ENV must be "test".',
  ]);
});

test('rejects a resource named for another environment', () => {
  const config = valid();

  config.env.test.r2_buckets = [
    { binding: 'FILES', bucket_name: 'rent-hub-files-prod' },
  ];

  const problems = findProblems(config);

  assert.match(
    problems[0],
    /env\.test\.r2_buckets needs a bucket_name ending in "-test"/u,
  );

  assert.match(problems[1], /is used by both prod and test/u);
});

test('rejects a database identifier shared by both environments', () => {
  const config = valid();

  config.env.test = environment('test', 'id-b');

  assert.deepEqual(findProblems(config), [
    'd1_databases database_id "id-b" is used by both prod and test.',
  ]);
});

test('rejects a route shared by both environments', () => {
  const config = valid();

  config.env.test.routes = ['api.prod.example.com'];

  assert.deepEqual(findProblems(config), [
    'routes "api.prod.example.com" is used by both prod and test.',
  ]);
});

test('rejects settings the check does not cover', () => {
  const config = valid();

  config.env.test.kv_namespaces = [{ binding: 'CACHE', id: 'id-d' }];

  config.env.test.d1_databases = [
    {
      binding: 'DB',
      database_id: 'id-a',
      database_name: 'rent-hub-test',
      preview_database_id: 'id-b',
    },
  ];

  assert.deepEqual(findProblems(config), [
    'env.test uses "kv_namespaces", which this check does not cover.',
    'env.test.d1_databases uses "preview_database_id", which this check does not cover.',
  ]);
});

test('rejects malformed configuration', () => {
  assert.deepEqual(findProblems([]), [
    'The configuration must be a JSON object.',
  ]);

  assert.deepEqual(findProblems({ env: [] }), ['"env" must be an object.']);

  assert.deepEqual(findProblems({ env: { test: 'x' } }), [
    'env.test must be an object.',
  ]);

  assert.deepEqual(
    findProblems({
      env: { test: { d1_databases: {}, vars: { RENT_HUB_ENV: 'test' } } },
    }),
    ['env.test.d1_databases must be a list of objects.'],
  );
});

test('rejects unreadable configuration files', () => {
  assert.deepEqual(
    checkFile('apps/api/wrangler.toml', () => ''),
    ['apps/api/wrangler.toml: use wrangler.json so this check can read it.'],
  );

  assert.deepEqual(
    checkFile('apps/api/wrangler.json', () => '{ // comment'),
    ['apps/api/wrangler.json: not valid JSON.'],
  );

  assert.deepEqual(
    checkFile('apps/api/wrangler.json', () => '{"vars":{}}'),
    [
      'apps/api/wrangler.json: "vars" is not allowed at the top level; declare it for each environment under "env".',
    ],
  );
});

test('passes for the configuration files in this repository', () => {
  const output = execFileSync(
    process.execPath,
    ['scripts/check-environments.ts'],
    { encoding: 'utf8' },
  );

  assert.match(output, /^Checked \d+ Cloudflare configuration file\(s\)\./u);
});

test('accepts a cron trigger and an email binding in an environment', () => {
  const config = valid();

  config.env.test.triggers = { crons: ['0 3 * * *'] };

  config.env.test.send_email = [{ name: 'EMAIL' }];

  assert.deepEqual(findProblems(config), []);
});

test('rejects a secret declared as a plain variable', () => {
  const config = valid();

  config.env.test.vars = { IDENTIFIER_KEY: 'value', RENT_HUB_ENV: 'test' };

  config.env.prod.vars = {
    RENT_HUB_ENV: 'prod',
    USAGE_ACCOUNT_ID: 'account',
    USAGE_ALERT_TO: 'owner@example.test',
    USAGE_API_TOKEN: 'token',
  };

  assert.deepEqual(findProblems(config), [
    'env.prod.vars.USAGE_ALERT_TO is a secret; set it with wrangler secret put.',
    'env.prod.vars.USAGE_API_TOKEN is a secret; set it with wrangler secret put.',
    'env.test.vars.IDENTIFIER_KEY is a secret; set it with wrangler secret put.',
  ]);
});

test('rejects recording emails in PROD', () => {
  const config = valid();

  config.env.test.vars = { EMAIL_DELIVERY: 'outbox', RENT_HUB_ENV: 'test' };

  config.env.prod.vars = { EMAIL_DELIVERY: 'outbox', RENT_HUB_ENV: 'prod' };

  assert.deepEqual(findProblems(config), [
    'env.prod.vars.EMAIL_DELIVERY "outbox" is only allowed in TEST.',
  ]);
});

test('accepts sending emails through Cloudflare in PROD', () => {
  const config = valid();

  config.env.prod.vars = { EMAIL_DELIVERY: 'cloudflare', RENT_HUB_ENV: 'prod' };

  assert.deepEqual(findProblems(config), []);
});

test("rejects a service binding to another environment's Worker", () => {
  const config = valid();

  config.env.test.services = [{ binding: 'API', service: 'rent-hub-api-prod' }];

  assert.deepEqual(findProblems(config), [
    'env.test.services needs a service ending in "-test".',
    'services service "rent-hub-api-prod" is used by both prod and test.',
  ]);
});
