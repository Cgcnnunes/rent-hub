import { ErrorCodeEnum, HttpStatusEnum } from '@rent-hub/contracts';

import { getHealth } from '../../application/index.ts';
import {
  ApiError,
  WORKER_CONFIGURATION_INVALID_EVENT,
  createHandler,
} from '../../index.ts';
import type { Application, RequestHandler, Route } from '../../index.ts';
import { consoleLogger } from '../index.ts';

import {
  createWorkerApplication,
  createWorkerUsageCheck,
  workerRequestContext,
} from './worker-api.ts';
import { readWorkerConfiguration } from './worker-configuration.ts';

const UNAVAILABLE_MESSAGE = 'The service is not available yet.';

const SCHEDULED_UNAVAILABLE_MESSAGE =
  'The scheduled purge did not run because the Worker configuration is invalid';

const INVALID_SETTINGS_FIELD = 'settings';

type UsageCheck = () => Promise<unknown>;

type WorkerState =
  | {
      application: Application;
      handler: RequestHandler;
      usageCheck: UsageCheck | null;
    }
  | { application: null; handler: RequestHandler; usageCheck: null };

// Answers every route except the health check, which the handler serves first.
const unavailable: Route = () =>
  Promise.reject(
    new ApiError(
      HttpStatusEnum.SERVICE_UNAVAILABLE,
      ErrorCodeEnum.SERVICE_UNAVAILABLE,
      UNAVAILABLE_MESSAGE,
    ),
  );

// One state per set of bindings: an isolate keeps its bindings for its lifetime.
const states = new WeakMap<object, WorkerState>();

function stateFor(settings: Readonly<Record<string, unknown>>): WorkerState {
  const known = states.get(settings);

  if (known) return known;

  const result = readWorkerConfiguration(settings);

  let state: WorkerState;

  if (result.ok) {
    const application = createWorkerApplication(result.configuration);

    state = {
      application,
      handler: application.handler,
      usageCheck: createWorkerUsageCheck(result.configuration),
    };
  } else {
    // The names say what to fix; the values are never logged.
    consoleLogger.error(WORKER_CONFIGURATION_INVALID_EVENT, {
      [INVALID_SETTINGS_FIELD]: result.invalid,
    });

    state = {
      application: null,
      handler: createHandler(getHealth, consoleLogger, [unavailable]),
      usageCheck: null,
    };
  }

  states.set(settings, state);

  return state;
}

/**
 * The deployed API Worker. With a valid configuration it serves the whole API and runs the purge
 * on its schedule, followed by the usage check where that is configured. Without one it answers the health check, answers every other route with a
 * safe 503, and fails the scheduled run, so that a missing setting is never replaced by a default.
 */
export const workerEntry = {
  fetch(
    request: Request,
    settings: Readonly<Record<string, unknown>>,
  ): Promise<Response> {
    return stateFor(settings).handler(request, workerRequestContext(request));
  },

  async scheduled(
    _controller: unknown,
    settings: Readonly<Record<string, unknown>>,
  ): Promise<void> {
    const { application, usageCheck } = stateFor(settings);

    if (application === null) throw new Error(SCHEDULED_UNAVAILABLE_MESSAGE);

    await application.purgeExpired();

    await usageCheck?.();
  },
};
