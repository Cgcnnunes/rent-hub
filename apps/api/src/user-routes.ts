import {
  HttpHeaderEnum,
  HttpMethodEnum,
  HttpStatusEnum,
} from '@rent-hub/contracts';

import type { AuthenticatedUser } from './application/auth/auth-service.ts';
import type { RequireUser } from './auth-routes.ts';
import { originNotAllowed } from './errors.ts';
import type { ApiError } from './errors.ts';
import type { Route } from './handler.ts';
import { NO_STORE } from './http.ts';
import type { RequestContext } from './http.ts';
import { matchPath } from './route-path.ts';
import type { PathParameters } from './route-path.ts';

const NO_STORE_HEADERS = { [HttpHeaderEnum.CACHE_CONTROL]: NO_STORE };

export interface RouteInput {
  context: RequestContext;
  parameters: PathParameters;
  request: Request;
  url: URL;
  user: AuthenticatedUser;
}

export interface RouteDefinition {
  handle(input: RouteInput): Promise<Response>;
  method: string;
  pattern: string;
}

export type ErrorMapper = (error: unknown) => ApiError | null;

export function json(body: unknown, status?: number): Response {
  return Response.json(body, { headers: NO_STORE_HEADERS, status });
}

export function noContent(): Response {
  return new Response(null, {
    headers: NO_STORE_HEADERS,
    status: HttpStatusEnum.NO_CONTENT,
  });
}

export function createUserRoutes(
  routes: RouteDefinition[],
  requireUser: RequireUser,
  appOrigin: string,
  toApiError: ErrorMapper,
): Route {
  return async (request, url, context) => {
    for (const route of routes) {
      if (route.method !== request.method) continue;

      const parameters = matchPath(route.pattern, url.pathname);

      if (!parameters) continue;

      if (
        request.method !== HttpMethodEnum.GET &&
        request.headers.get(HttpHeaderEnum.ORIGIN) !== appOrigin
      ) {
        throw originNotAllowed();
      }

      const user = await requireUser(request);

      try {
        return await route.handle({ context, parameters, request, url, user });
      } catch (error) {
        throw toApiError(error) ?? error;
      }
    }

    return null;
  };
}
