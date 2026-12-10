import { HttpMethodEnum } from '@rent-hub/contracts';
import type { DashboardResponse } from '@rent-hub/contracts';

import { accountApiError } from './account-routes.ts';
import type { DashboardService } from './application/dashboard/index.ts';
import type { RequireUser } from './auth-routes.ts';
import type { Route } from './handler.ts';
import { requireKnownParameters } from './request-body.ts';
import { ACCOUNT_PATH } from './route-path.ts';
import { createUserRoutes, json } from './user-routes.ts';

const NO_PARAMETERS: readonly string[] = [];

export function createDashboardRoutes(
  dashboard: DashboardService,
  requireUser: RequireUser,
  appOrigin: string,
): Route {
  return createUserRoutes(
    [
      {
        async handle({ parameters, url, user }) {
          requireKnownParameters(url, NO_PARAMETERS);

          const body: DashboardResponse = {
            data: await dashboard.get(user, parameters.accountId),
          };

          return json(body);
        },
        method: HttpMethodEnum.GET,
        pattern: `${ACCOUNT_PATH}/dashboard`,
      },
    ],
    requireUser,
    appOrigin,
    accountApiError,
  );
}
