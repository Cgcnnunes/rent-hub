import { once } from 'node:events';
import { rmSync } from 'node:fs';
import type { Server } from 'node:http';
import { fileURLToPath } from 'node:url';

import {
  createLocalEmailSender,
  localDataPaths,
  migrateLocalData,
} from '../infrastructure/local/index.ts';
import { createNodeApplication, createNodeServer } from '../node/index.ts';
import type { NodeApplicationOptions } from '../node/index.ts';

import { journeyOutboxResponse } from './journey-outbox.ts';

// Apart from the development data, inside the same ignored directory.
const JOURNEY_DATA_DIRECTORY = fileURLToPath(new URL('../../.local/journeys/', import.meta.url));

// Lets the system choose a free port.
const ANY_PORT = 0;

const LISTENING_EVENT = 'listening';

export interface JourneyNodeApi {
  /** The host and port the server listens on. */
  address: string;

  server: Server;
}

/** Starts the API's Node server on empty data, plus the outbox route the journeys read emails from. */
export async function startJourneyNodeApi(
  host: string,
  options: Omit<NodeApplicationOptions, 'emailSender'>,
): Promise<JourneyNodeApi> {
  // A stopped run can leave its data behind, so each start removes it.
  rmSync(JOURNEY_DATA_DIRECTORY, { force: true, recursive: true });

  const paths = localDataPaths(JOURNEY_DATA_DIRECTORY);

  migrateLocalData(paths);

  const latestEmails = new Map<string, string>();

  const localSender = createLocalEmailSender(paths.outbox);

  const application = createNodeApplication(paths, {
    ...options,
    emailSender: {
      async send(message) {
        await localSender.send(message);

        latestEmails.set(message.to, message.text);
      },
    },
  });

  const server = createNodeServer(async (request, context) => {
    const email = await journeyOutboxResponse(request, (recipient) =>
      Promise.resolve(latestEmails.get(recipient) ?? null),
    );

    return email ?? application.handler(request, context);
  });

  server.listen(ANY_PORT, host);

  await once(server, LISTENING_EVENT);

  const address = server.address();

  if (address === null || typeof address === 'string') {
    throw new Error('Expected the Node server to listen on a port');
  }

  return { address: `${host}:${address.port}`, server };
}
