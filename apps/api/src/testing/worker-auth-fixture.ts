import { workerRequestContext } from '../infrastructure/cloudflare/index.ts';

import { fixtureApplication } from './worker-fixture-application.ts';
import type { FixtureEnvironment } from './worker-fixture-application.ts';

export default {
  fetch(request: Request, environment: FixtureEnvironment): Promise<Response> {
    return fixtureApplication(environment).handler(
      request,
      workerRequestContext(request),
    );
  },

  async scheduled(
    _controller: unknown,
    environment: FixtureEnvironment,
  ): Promise<void> {
    await fixtureApplication(environment).purgeExpired();
  },
};
