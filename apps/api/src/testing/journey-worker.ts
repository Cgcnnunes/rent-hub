import { API_BASE_PATH, HttpStatusEnum } from '@rent-hub/contracts';

import { workerEntry } from '../infrastructure/cloudflare/index.ts';
import {
  createD1Database,
  latestOutboxEmail,
} from '../infrastructure/sql/index.ts';
import type { D1DatabaseLike } from '../infrastructure/sql/index.ts';

// Where the browser journeys read the latest email sent to an address; a Worker module exports only handlers.
const JOURNEY_OUTBOX_PATH = '/test-outbox';

// The query parameter that names the recipient.
const JOURNEY_OUTBOX_RECIPIENT = 'to';

interface JourneyEnvironment extends Record<string, unknown> {
  ASSETS: { fetch(request: Request): Promise<Response> };
  DB: D1DatabaseLike;
}

async function latestEmail(
  environment: JourneyEnvironment,
  recipient: string | null,
): Promise<Response> {
  const body =
    recipient === null
      ? null
      : await latestOutboxEmail(createD1Database(environment.DB), recipient);

  return body === null
    ? new Response(null, { status: HttpStatusEnum.NOT_FOUND })
    : new Response(body);
}

// The website and the deployed API's Worker entry on one origin, as the browser sees them when deployed.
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
      return workerEntry.fetch(request, environment);
    }

    return environment.ASSETS.fetch(request);
  },
};
