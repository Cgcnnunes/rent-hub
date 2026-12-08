import type {
  FieldError,
  Preferences,
  PreferencesResponse,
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
import { API_BASE_PATH } from './handler.ts';
import type { Route } from './handler.ts';
import { GET_METHOD, PATCH_METHOD } from './http.ts';
import {
  INVALID_CODE,
  REQUIRED_CODE,
  UNKNOWN_FIELD_CODE,
  readJsonObject,
} from './request-body.ts';
import { createUserRoutes, json } from './user-routes.ts';

const PREFERENCES_PATH = `${API_BASE_PATH}/me/preferences`;

const BODY_FIELD = 'body';

function parseChanges(input: Record<string, unknown>): Partial<Preferences> {
  const changes: Partial<Preferences> = {};

  const problems: FieldError[] = [];

  const invalid = (field: string): void => {
    problems.push({ code: INVALID_CODE, field });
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
        problems.push({ code: UNKNOWN_FIELD_CODE, field });
    }
  }

  if (Object.keys(input).length === 0) {
    problems.push({ code: REQUIRED_CODE, field: BODY_FIELD });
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
        method: GET_METHOD,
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
        method: PATCH_METHOD,
        pattern: PREFERENCES_PATH,
      },
    ],
    requireUser,
    appOrigin,
    () => null,
  );
}
