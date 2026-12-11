import { HttpStatusEnum } from '@rent-hub/contracts';

import { workerEntry } from '../infrastructure/cloudflare/index.ts';
import {
  createD1Database,
  latestOutboxEmail,
} from '../infrastructure/sql/index.ts';
import type { D1DatabaseLike } from '../infrastructure/sql/index.ts';

// Where the browser journeys read the latest email sent to an address, on the website's origin.
// It is under /api/ so that the website Worker forwards it here; only this test Worker has it.
const JOURNEY_OUTBOX_PATH = '/api/test-outbox';

// The query parameter that names the recipient.
const JOURNEY_OUTBOX_RECIPIENT = 'to';

interface JourneyEnvironment extends Record<string, unknown> {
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

// The deployed API entry, plus the outbox route the journeys read emails from.
export default {
  fetch(request: Request, environment: JourneyEnvironment): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === JOURNEY_OUTBOX_PATH) {
      return latestEmail(
        environment,
        url.searchParams.get(JOURNEY_OUTBOX_RECIPIENT),
      );
    }

    return workerEntry.fetch(request, environment);
  },
};
