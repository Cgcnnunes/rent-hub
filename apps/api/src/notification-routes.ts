import {
  FieldErrorCodeEnum,
  HttpMethodEnum,
  QueryParameterEnum,
  RequestFieldEnum,
} from '@rent-hub/contracts';
import type {
  CalendarResponse,
  NotificationListResponse,
  NotificationResponse,
} from '@rent-hub/contracts';

import { accountApiError } from './account-routes.ts';
import { NotificationError } from './application/notifications/index.ts';
import type {
  CalendarRange,
  NotificationService,
} from './application/notifications/index.ts';
import type { RequireUser } from './auth-routes.ts';
import { isCalendarRange } from './domain/index.ts';
import { apiNotFound, forbidden, malformedRequest } from './errors.ts';
import type { ApiError } from './errors.ts';
import { createReader, finish } from './field-reader.ts';
import type { Input } from './field-reader.ts';
import type { Route } from './handler.ts';
import { ACCOUNT_PATH } from './route-path.ts';
import {
  dateParameter,
  readJsonObject,
  requireKnownParameters,
} from './request-body.ts';
import { createUserRoutes, json } from './user-routes.ts';

const NOTIFICATIONS_PATH = `${ACCOUNT_PATH}/notifications`;
const NOTIFICATION_PATH = `${NOTIFICATIONS_PATH}/:notificationId`;
const CALENDAR_PATH = `${ACCOUNT_PATH}/calendar`;

const NOTIFICATION_FIELDS = [RequestFieldEnum.READ];

const CALENDAR_PARAMETERS: readonly string[] = [
  QueryParameterEnum.FROM,
  QueryParameterEnum.TO,
];

const LAST_PAGE = { nextCursor: null };

function toApiError(error: unknown): ApiError | null {
  if (!(error instanceof NotificationError)) return accountApiError(error);

  return error.reason === 'forbidden' ? forbidden() : apiNotFound();
}

function parseRead(input: Input): boolean {
  const reader = createReader(input, NOTIFICATION_FIELDS, false);

  const read = input[RequestFieldEnum.READ];

  if (typeof read !== 'boolean') {
    reader.problems.push({
      code:
        read === undefined
          ? FieldErrorCodeEnum.REQUIRED
          : FieldErrorCodeEnum.INVALID,
      field: RequestFieldEnum.READ,
    });
  }

  finish(reader);

  return read === true;
}

// Both ends are required calendar dates, from no later than to, at most 366 days apart.
function readRange(url: URL): CalendarRange {
  requireKnownParameters(url, CALENDAR_PARAMETERS);

  const from = dateParameter(url, QueryParameterEnum.FROM);

  const to = dateParameter(url, QueryParameterEnum.TO);

  if (from === null || to === null || !isCalendarRange(from, to)) {
    throw malformedRequest();
  }

  return { from, to };
}

export function createNotificationRoutes(
  notifications: NotificationService,
  requireUser: RequireUser,
  appOrigin: string,
): Route {
  return createUserRoutes(
    [
      {
        async handle({ parameters, user }) {
          const list = await notifications.list(user, parameters.accountId);

          const body: NotificationListResponse = {
            data: list.notifications,
            page: LAST_PAGE,
            unreadCount: list.unreadCount,
          };

          return json(body);
        },
        method: HttpMethodEnum.GET,
        pattern: NOTIFICATIONS_PATH,
      },
      {
        async handle({ parameters, request, user }) {
          const read = parseRead(await readJsonObject(request));

          const body: NotificationResponse = {
            data: await notifications.update(
              user,
              parameters.accountId,
              parameters.notificationId,
              read,
            ),
          };

          return json(body);
        },
        method: HttpMethodEnum.PATCH,
        pattern: NOTIFICATION_PATH,
      },
      {
        async handle({ parameters, url, user }) {
          const range = readRange(url);

          const body: CalendarResponse = {
            data: await notifications.calendar(
              user,
              parameters.accountId,
              range,
            ),
            ...range,
          };

          return json(body);
        },
        method: HttpMethodEnum.GET,
        pattern: CALENDAR_PATH,
      },
    ],
    requireUser,
    appOrigin,
    toApiError,
  );
}
