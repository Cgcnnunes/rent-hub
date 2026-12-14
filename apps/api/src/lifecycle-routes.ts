import type { ActivityListResponse, DeletedItemListResponse } from '@rent-hub/contracts';
import { ErrorCodeEnum, HttpMethodEnum } from '@rent-hub/contracts';

import { accountApiError } from './account-routes.ts';
import { LifecycleError } from './application/lifecycle/index.ts';
import type { LifecycleService } from './application/lifecycle/index.ts';
import type { RequireUser } from './auth-routes.ts';
import { apiNotFound, conflict, forbidden, malformedRequest } from './errors.ts';
import type { ApiError } from './errors.ts';
import type { Route } from './handler.ts';
import { readPage } from './request-body.ts';
import { ACCOUNT_PATH } from './route-path.ts';
import { createUserRoutes, json, noContent } from './user-routes.ts';

const DELETED_ITEMS_PATH = `${ACCOUNT_PATH}/deleted-items`;

const RESTORE_PATH = `${DELETED_ITEMS_PATH}/:resourceType/:resourceId/restore`;

const ACTIVITY_PATH = `${ACCOUNT_PATH}/activity`;

const LAST_PAGE = { nextCursor: null };

function toApiError(error: unknown): ApiError | null {
  if (!(error instanceof LifecycleError)) return accountApiError(error);

  switch (error.reason) {
    case 'forbidden':
      return forbidden();
    case 'invalid_cursor':
      return malformedRequest();
    case 'not_found':
      return apiNotFound();
    case 'parent_deleted':
      return conflict(
        ErrorCodeEnum.PARENT_DELETED,
        'Restore the record this item belongs to first.',
      );
  }
}

export function createLifecycleRoutes(
  lifecycle: LifecycleService,
  requireUser: RequireUser,
  appOrigin: string,
): Route {
  return createUserRoutes(
    [
      {
        async handle({ parameters, user }) {
          const body: DeletedItemListResponse = {
            data: await lifecycle.listDeletedItems(user, parameters.accountId),
            page: LAST_PAGE,
          };

          return json(body);
        },
        method: HttpMethodEnum.GET,
        pattern: DELETED_ITEMS_PATH,
      },
      {
        async handle({ parameters, user }) {
          await lifecycle.restore(user, parameters.accountId, {
            resourceId: parameters.resourceId,
            resourceType: parameters.resourceType,
          });

          return noContent();
        },
        method: HttpMethodEnum.POST,
        pattern: RESTORE_PATH,
      },
      {
        async handle({ parameters, url, user }) {
          const { cursor, limit } = readPage(url);

          const page = await lifecycle.listActivity(user, parameters.accountId, limit, cursor);

          const body: ActivityListResponse = {
            data: page.entries,
            page: { nextCursor: page.nextCursor },
          };

          return json(body);
        },
        method: HttpMethodEnum.GET,
        pattern: ACTIVITY_PATH,
      },
    ],
    requireUser,
    appOrigin,
    toApiError,
  );
}
