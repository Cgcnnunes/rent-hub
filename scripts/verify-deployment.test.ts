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

const SIGNED_OUT = '{"error":{"code":"UNAUTHENTICATED"}}';

const UNAVAILABLE = '{"error":{"code":"SERVICE_UNAVAILABLE"}}';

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
  if (url === `${API}/api/v1/health` || url === `${WEB}/api/v1/health`) {
    return respond(200, 'application/json', HEALTHY);
  }

  if (url === `${API}/api/v1/me`) {
    return respond(401, 'application/json', SIGNED_OUT);
  }

  if (url.startsWith(API)) return respond(404, 'application/json', '{}');

  if (url === `${WEB}/`) return respond(200, 'text/html; charset=utf-8', PAGE);

  return respond(404, 'text/html; charset=utf-8', PAGE);
}

const noSleep = async (): Promise<void> => undefined;

test('accepts an environment that answers as expected', async () => {
  assert.deepEqual(
    await verify(smokeChecks(API, WEB, 'test'), {
      fetcher: healthyEnvironment,
      sleep: noSleep,
    }),
    [],
  );
});

test('retries until a new deployment starts answering', async () => {
  let calls = 0;

  let sleeps = 0;

  const problems = await verify([smokeChecks(API, WEB, 'test')[1]], {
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
  const problems = await verify(smokeChecks(API, WEB, 'test'), {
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
    'API signed-out request: expected status 401, got 500.',
  ]);
});

test('expects an unconfigured API outside TEST', async () => {
  const checks = smokeChecks(API, WEB, 'prod');

  const unconfigured = (url: string): Promise<Response> =>
    url.startsWith(API) && !url.endsWith('/health')
      ? respond(503, 'application/json', UNAVAILABLE)
      : healthyEnvironment(url);

  assert.deepEqual(
    await verify(checks, { fetcher: unconfigured, sleep: noSleep }),
    [],
  );

  assert.deepEqual(
    await verify(checks, {
      fetcher: healthyEnvironment,
      sleep: noSleep,
      attempts: 1,
    }),
    ['API unconfigured: expected status 503, got 401.'],
  );
});

test('rejects a TEST API that is not configured', async () => {
  const problems = await verify(smokeChecks(API, WEB, 'test'), {
    fetcher: (url) =>
      url.startsWith(API) && !url.endsWith('/health')
        ? respond(503, 'application/json', UNAVAILABLE)
        : healthyEnvironment(url),
    sleep: noSleep,
    attempts: 1,
  });

  assert.deepEqual(problems, [
    'API unknown route: expected status 404, got 503.',
    'API signed-out request: expected status 401, got 503.',
  ]);
});

test('explains each kind of mismatch', async () => {
  const [health, page] = smokeChecks(API, WEB, 'test');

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
