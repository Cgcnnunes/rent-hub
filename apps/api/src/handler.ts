import type { HealthResponse } from '@rent-hub/contracts';
import {
  API_BASE_PATH,
  HttpHeaderEnum,
  HttpMethodEnum,
} from '@rent-hub/contracts';

import { getHealth } from './application/index.ts';
import type { HealthStatus, Logger } from './application/index.ts';
import { ApiError, errorResponse, internalError, notFound } from './errors.ts';
import type { RequestContext } from './http.ts';
import { consoleLogger } from './infrastructure/index.ts';
import { REQUEST_FAILED_EVENT } from './log-events.ts';

const HEALTH_PATH = `${API_BASE_PATH}/health`;

const UNKNOWN_CLIENT: RequestContext = { clientAddress: null };

// The log field that names the kind of error. Only the name is logged: a message can hold data.
const ERROR_NAME_FIELD = 'error';

const UNKNOWN_ERROR_NAME = 'unknown';

export type Route = (
  request: Request,
  url: URL,
  context: RequestContext,
) => Promise<Response | null>;

export type RequestHandler = (
  request: Request,
  context?: RequestContext,
) => Promise<Response>;

export function createHandler(
  health: () => HealthStatus,
  logger: Logger,
  routes: Route[] = [],
): RequestHandler {
  async function respond(
    request: Request,
    context: RequestContext,
    requestId: string,
  ): Promise<Response> {
    try {
      const url = new URL(request.url);

      if (
        request.method === HttpMethodEnum.GET &&
        url.pathname === HEALTH_PATH
      ) {
        const body: HealthResponse = { data: health() };

        return Response.json(body);
      }

      for (const route of routes) {
        const response = await route(request, url, context);

        if (response) return response;
      }

      return notFound(requestId);
    } catch (error) {
      if (error instanceof ApiError) return errorResponse(error, requestId);

      logger.error(REQUEST_FAILED_EVENT, {
        [ERROR_NAME_FIELD]:
          error instanceof Error ? error.name : UNKNOWN_ERROR_NAME,
      });

      return internalError(requestId);
    }
  }

  return async (request, context = UNKNOWN_CLIENT) => {
    const requestId = crypto.randomUUID();

    const response = await respond(request, context, requestId);

    response.headers.set(HttpHeaderEnum.REQUEST_ID, requestId);

    return response;
  };
}

export const handleRequest = createHandler(getHealth, consoleLogger);
