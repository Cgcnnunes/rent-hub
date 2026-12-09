import type {
  ActivityListResponse,
  DeletedItemListResponse,
} from '@rent-hub/contracts';
import {
  API_BASE_PATH,
  ErrorCodeEnum,
  HttpMethodEnum,
  QueryParameterEnum,
} from '@rent-hub/contracts';

import { accountApiError } from './account-routes.ts';
import { LifecycleError } from './application/lifecycle/lifecycle-service.ts';
import type { LifecycleService } from './application/lifecycle/lifecycle-service.ts';
import {
  DEFAULT_PAGE_SIZE,
  MAXIMUM_PAGE_SIZE,
} from './application/pagination.ts';
import type { RequireUser } from './auth-routes.ts';
import {
  apiNotFound,
  conflict,
  forbidden,
  malformedRequest,
} from './errors.ts';
import type { ApiError } from './errors.ts';
import type { Route } from './handler.ts';
import { createUserRoutes, json, noContent } from './user-routes.ts';

const ACCOUNT_PATH = `${API_BASE_PATH}/accounts/:accountId`;

const DELETED_ITEMS_PATH = `${ACCOUNT_PATH}/deleted-items`;

const RESTORE_PATH = `${DELETED_ITEMS_PATH}/:resourceType/:resourceId/restore`;

const ACTIVITY_PATH = `${ACCOUNT_PATH}/activity`;

const PAGE_PARAMETERS: readonly string[] = [
  QueryParameterEnum.CURSOR,
  QueryParameterEnum.LIMIT,
];

const LIMIT_PATTERN = /^[1-9][0-9]{0,2}$/;

const CURSOR_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

const LAST_PAGE = { nextCursor: null };

interface PageRequest {
  cursor: string | null;
  limit: number;
}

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

function readPage(url: URL): PageRequest {
  for (const name of url.searchParams.keys()) {
    if (
      !PAGE_PARAMETERS.includes(name) ||
      url.searchParams.getAll(name).length > 1
    ) {
      throw malformedRequest();
    }
  }

  const rawLimit = url.searchParams.get(QueryParameterEnum.LIMIT);

  const cursor = url.searchParams.get(QueryParameterEnum.CURSOR);

  if (rawLimit !== null && !LIMIT_PATTERN.test(rawLimit)) {
    throw malformedRequest();
  }

  if (cursor !== null && !CURSOR_PATTERN.test(cursor)) throw malformedRequest();

  const limit = rawLimit === null ? DEFAULT_PAGE_SIZE : Number(rawLimit);

  if (limit > MAXIMUM_PAGE_SIZE) throw malformedRequest();

  return { cursor, limit };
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

          const page = await lifecycle.listActivity(
            user,
            parameters.accountId,
            limit,
            cursor,
          );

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
