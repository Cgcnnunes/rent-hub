import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  deployedCommit,
  runCheck,
  smokeChecks,
  verify,
} from './verify-deployment.ts';

const API = 'https://api.example';

const WEB = 'https://web.example';

const HEALTHY = '{"data":{"status":"ok"}}';

const PAGE = '<!DOCTYPE html><html></html>';

function respond(
  status: number,
  contentType: string,
  body: string,
): Promise<Response> {
  return Promise.resolve(
    new Response(body, { status, headers: { 'content-type': contentType } }),
  );
}

function healthyEnvironment(url: string): Promise<Response> {
  if (url === `${API}/api/v1/health`) {
    return respond(200, 'application/json', HEALTHY);
  }

  if (url.startsWith(API)) return respond(404, 'application/json', '{}');

  if (url === `${WEB}/`) return respond(200, 'text/html; charset=utf-8', PAGE);

  return respond(404, 'text/html; charset=utf-8', PAGE);
}

const noSleep = async (): Promise<void> => undefined;

test('accepts an environment that answers as expected', async () => {
  assert.deepEqual(
    await verify(smokeChecks(API, WEB), {
      fetcher: healthyEnvironment,
      sleep: noSleep,
    }),
    [],
  );
});

test('retries until a new deployment starts answering', async () => {
  let calls = 0;

  let sleeps = 0;

  const problems = await verify([smokeChecks(API, WEB)[2]], {
    fetcher: (url) => {
      calls += 1;

      return calls < 3
        ? respond(404, 'text/plain', 'Not found')
        : healthyEnvironment(url);
    },
    sleep: async () => {
      sleeps += 1;
    },
  });

  assert.deepEqual(problems, []);

  assert.equal(sleeps, 2);
});

test('reports every check that keeps failing', async () => {
  const problems = await verify(smokeChecks(API, WEB), {
    fetcher: (url) =>
      url.startsWith(API)
        ? respond(500, 'application/json', '{}')
        : healthyEnvironment(url),
    sleep: noSleep,
    attempts: 2,
  });

  assert.deepEqual(problems, [
    'API health: expected status 200, got 500.',
    'API unknown route: expected status 404, got 500.',
  ]);
});

test('explains each kind of mismatch', async () => {
  const [health, , page] = smokeChecks(API, WEB);

  assert.equal(
    await runCheck(health, () => respond(200, 'text/html', HEALTHY)),
    'API health: expected application/json, got "text/html".',
  );

  assert.equal(
    await runCheck(health, () => respond(200, 'application/json', 'oops')),
    'API health: the body is not JSON.',
  );

  assert.equal(
    await runCheck(health, () =>
      respond(200, 'application/json', '{"data":{"status":"down"}}'),
    ),
    'API health: unexpected JSON body.',
  );

  assert.equal(
    await runCheck(page, () => respond(200, 'text/html', 'plain')),
    'Website start page: the body does not contain "<!DOCTYPE html>".',
  );

  assert.equal(
    await runCheck(page, () => Promise.reject(new Error('offline'))),
    `Website start page: no answer from ${WEB}/.`,
  );
});

test('reads the commit of the live Worker version', () => {
  const status = {
    annotations: { 'workers/message': 'abc123' },
    versions: [{ version_id: 'one', percentage: 100 }],
  };

  assert.equal(deployedCommit(status), 'abc123');

  assert.equal(
    deployedCommit({ ...status, versions: [{ percentage: 50 }] }),
    null,
  );

  assert.equal(deployedCommit({ ...status, annotations: {} }), null);

  assert.equal(deployedCommit('unexpected'), null);
});
