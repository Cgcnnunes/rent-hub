import { HttpStatusEnum } from '@rent-hub/contracts';

// Where the browser journeys read the latest email sent to an address, on the website's origin.
// It is under /api/ so that the website Worker forwards it; only the journey servers have it.
const JOURNEY_OUTBOX_PATH = '/api/test-outbox';

// The query parameter that names the recipient.
const JOURNEY_OUTBOX_RECIPIENT = 'to';

/** The answer to a request for an email, or null when the request is for the API itself. */
export async function journeyOutboxResponse(
  request: Request,
  latestEmail: (recipient: string) => Promise<string | null>,
): Promise<Response | null> {
  const url = new URL(request.url);

  if (url.pathname !== JOURNEY_OUTBOX_PATH) return null;

  const recipient = url.searchParams.get(JOURNEY_OUTBOX_RECIPIENT);

  const body = recipient === null ? null : await latestEmail(recipient);

  return body === null
    ? new Response(null, { status: HttpStatusEnum.NOT_FOUND })
    : new Response(body);
}
