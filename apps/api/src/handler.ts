import type { HealthResponse } from '@rent-hub/contracts';

import { getHealth } from './application/health.ts';
import type { HealthStatus } from './application/health.ts';
import type { Logger } from './application/logger.ts';
import { internalError, notFound } from './errors.ts';
import { GET_METHOD } from './http.ts';
import { consoleLogger } from './infrastructure/console-logger.ts';
import { REQUEST_FAILED_EVENT } from './log-events.ts';

const API_BASE_PATH = '/api/v1';

const HEALTH_PATH = `${API_BASE_PATH}/health`;

export function createHandler(
  health: () => HealthStatus,
  logger: Logger,
): (request: Request) => Response {
  return (request) => {
    try {
      const url = new URL(request.url);

      if (request.method === GET_METHOD && url.pathname === HEALTH_PATH) {
        const body: HealthResponse = { data: health() };

        return Response.json(body);
      }

      return notFound();
    } catch {
      logger.error(REQUEST_FAILED_EVENT);

      return internalError();
    }
  };
}

export const handleRequest = createHandler(getHealth, consoleLogger);
