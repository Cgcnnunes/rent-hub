import type {
  FieldError,
  Preferences,
  PreferencesResponse,
} from '@rent-hub/contracts';
import {
  API_BASE_PATH,
  FieldErrorCodeEnum,
  HttpMethodEnum,
  RequestFieldEnum,
} from '@rent-hub/contracts';

import type { PreferencesService } from './application/preferences/preferences-service.ts';
import type { RequireUser } from './auth-routes.ts';
import {
  isDateFormat,
  isLocale,
  isTheme,
  isTimeZone,
} from './domain/preferences.ts';
import { validationFailed } from './errors.ts';
import type { Route } from './handler.ts';
import { readJsonObject } from './request-body.ts';
import { createUserRoutes, json } from './user-routes.ts';

const PREFERENCES_PATH = `${API_BASE_PATH}/me/preferences`;

function parseChanges(input: Record<string, unknown>): Partial<Preferences> {
  const changes: Partial<Preferences> = {};

  const problems: FieldError[] = [];

  const invalid = (field: string): void => {
    problems.push({ code: FieldErrorCodeEnum.INVALID, field });
  };

  for (const [field, value] of Object.entries(input)) {
    switch (field) {
      case 'dateFormat':
        if (isDateFormat(value)) changes.dateFormat = value;
        else invalid(field);

        break;
      case 'locale':
        if (isLocale(value)) changes.locale = value;
        else invalid(field);

        break;
      case 'theme':
        if (isTheme(value)) changes.theme = value;
        else invalid(field);

        break;
      case 'timeZone':
        if (isTimeZone(value)) changes.timeZone = value;
        else invalid(field);

        break;
      default:
        problems.push({ code: FieldErrorCodeEnum.UNKNOWN_FIELD, field });
    }
  }

  if (Object.keys(input).length === 0) {
    problems.push({
      code: FieldErrorCodeEnum.REQUIRED,
      field: RequestFieldEnum.BODY,
    });
  }

  if (problems.length > 0) throw validationFailed(problems);

  return changes;
}

export function createPreferencesRoutes(
  preferences: PreferencesService,
  requireUser: RequireUser,
  appOrigin: string,
): Route {
  return createUserRoutes(
    [
      {
        async handle({ user }) {
          const body: PreferencesResponse = {
            data: await preferences.get(user),
          };

          return json(body);
        },
        method: HttpMethodEnum.GET,
        pattern: PREFERENCES_PATH,
      },
      {
        async handle({ request, user }) {
          const changes = parseChanges(await readJsonObject(request));

          const body: PreferencesResponse = {
            data: await preferences.update(user, changes),
          };

          return json(body);
        },
        method: HttpMethodEnum.PATCH,
        pattern: PREFERENCES_PATH,
      },
    ],
    requireUser,
    appOrigin,
    () => null,
  );
}
