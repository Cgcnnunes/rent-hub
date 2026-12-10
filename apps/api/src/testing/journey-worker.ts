import { API_BASE_PATH, HttpStatusEnum } from '@rent-hub/contracts';

import { workerRequestContext } from '../infrastructure/cloudflare/index.ts';

import { fixtureApplication } from './worker-fixture-application.ts';
import type { FixtureEnvironment } from './worker-fixture-application.ts';

// Where the browser journeys read the latest email sent to an address; a Worker module exports only handlers.
const JOURNEY_OUTBOX_PATH = '/test-outbox';

// The query parameter that names the recipient.
const JOURNEY_OUTBOX_RECIPIENT = 'to';

const LATEST_EMAIL_SQL =
  'SELECT body FROM test_outbox WHERE recipient = ? ORDER BY rowid DESC LIMIT 1';

interface JourneyEnvironment extends FixtureEnvironment {
  ASSETS: { fetch(request: Request): Promise<Response> };
}

function isEmail(row: unknown): row is { body: string } {
  return (
    typeof row === 'object' &&
    row !== null &&
    'body' in row &&
    typeof row.body === 'string'
  );
}

async function latestEmail(
  environment: JourneyEnvironment,
  recipient: string | null,
): Promise<Response> {
  const { results } = await environment.DB.prepare(LATEST_EMAIL_SQL)
    .bind(recipient)
    .all();
  const [email] = results;

  return isEmail(email)
    ? new Response(email.body)
    : new Response(null, { status: HttpStatusEnum.NOT_FOUND });
}

// The website and the API on one origin, as the browser sees them when deployed.
export default {
  fetch(request: Request, environment: JourneyEnvironment): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === JOURNEY_OUTBOX_PATH) {
      return latestEmail(
        environment,
        url.searchParams.get(JOURNEY_OUTBOX_RECIPIENT),
      );
    }

    if (url.pathname.startsWith(`${API_BASE_PATH}/`)) {
      return fixtureApplication(environment).handler(
        request,
        workerRequestContext(request),
      );
    }

    return environment.ASSETS.fetch(request);
  },
};
