/*
 * The website's Worker. Cloudflare serves every page from the static export without running this
 * script: `assets.run_worker_first` in wrangler.json sends only `/api/*` here, so page loads stay
 * free and outside the daily request allowance. The script forwards those requests, unchanged, to
 * the API Worker of the same environment through the `API` service binding. Website and API then
 * share one origin, which the API's strict session cookie and origin check need.
 */

// Must match `assets.run_worker_first` in wrangler.json.
const API_PATH_PREFIX = '/api/';

interface Fetcher {
  fetch(request: Request): Promise<Response>;
}

export interface WebsiteEnvironment {
  API: Fetcher;
  ASSETS: Fetcher;
}

export default {
  fetch(request: Request, environment: WebsiteEnvironment): Promise<Response> {
    const { pathname } = new URL(request.url);

    return pathname.startsWith(API_PATH_PREFIX)
      ? environment.API.fetch(request)
      : environment.ASSETS.fetch(request);
  },
};
