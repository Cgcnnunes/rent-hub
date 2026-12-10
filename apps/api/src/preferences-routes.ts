import type {
  FieldError,
  FieldErrorCode,
  Preferences,
  PreferencesResponse,
} from '@rent-hub/contracts';
import {
  API_BASE_PATH,
  FieldErrorCodeEnum,
  HttpMethodEnum,
  RequestFieldEnum,
} from '@rent-hub/contracts';

import type { PreferencesService } from './application/preferences/index.ts';
import type { RequireUser } from './auth-routes.ts';
import { isDateFormat, isLocale, isTheme, isTimeZone } from './domain/index.ts';
import { validationFailed } from './errors.ts';
import type { Route } from './handler.ts';
import { readJsonObject } from './request-body.ts';
import { createUserRoutes, json } from './user-routes.ts';

const PREFERENCES_PATH = `${API_BASE_PATH}/me/preferences`;

// Applies one requested change; returns the problem with it, or null when it is valid.
function applyChange(
  changes: Partial<Preferences>,
  field: string,
  value: unknown,
): FieldErrorCode | null {
  switch (field) {
    case 'dateFormat':
      if (!isDateFormat(value)) return FieldErrorCodeEnum.INVALID;

      changes.dateFormat = value;

      return null;
    case 'locale':
      if (!isLocale(value)) return FieldErrorCodeEnum.INVALID;

      changes.locale = value;

      return null;
    case 'notifyOverdueRent':
      if (typeof value !== 'boolean') return FieldErrorCodeEnum.INVALID;

      changes.notifyOverdueRent = value;

      return null;
    case 'notifyRenewalReminders':
      if (typeof value !== 'boolean') return FieldErrorCodeEnum.INVALID;

      changes.notifyRenewalReminders = value;

      return null;
    case 'theme':
      if (!isTheme(value)) return FieldErrorCodeEnum.INVALID;

      changes.theme = value;

      return null;
    case 'timeZone':
      if (!isTimeZone(value)) return FieldErrorCodeEnum.INVALID;

      changes.timeZone = value;

      return null;
    default:
      return FieldErrorCodeEnum.UNKNOWN_FIELD;
  }
}

function parseChanges(input: Record<string, unknown>): Partial<Preferences> {
  const changes: Partial<Preferences> = {};

  const problems: FieldError[] = [];

  for (const [field, value] of Object.entries(input)) {
    const code = applyChange(changes, field, value);

    if (code !== null) problems.push({ code, field });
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
