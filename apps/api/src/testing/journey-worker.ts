import { workerEntry } from '../infrastructure/cloudflare/index.ts';
import { createD1Database, latestOutboxEmail } from '../infrastructure/sql/index.ts';
import type { D1DatabaseLike } from '../infrastructure/sql/index.ts';

import { journeyOutboxResponse } from './journey-outbox.ts';

interface JourneyEnvironment extends Record<string, unknown> {
  DB: D1DatabaseLike;
}

// The deployed API entry, plus the outbox route the journeys read emails from.
export default {
  async fetch(request: Request, environment: JourneyEnvironment): Promise<Response> {
    const email = await journeyOutboxResponse(request, (recipient) =>
      latestOutboxEmail(createD1Database(environment.DB), recipient),
    );

    return email ?? workerEntry.fetch(request, environment);
  },
};
