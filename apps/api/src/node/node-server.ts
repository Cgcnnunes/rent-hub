import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { HttpHeaderEnum, HttpMethodEnum } from '@rent-hub/contracts';

import type { Logger } from '../application/index.ts';
import {
  NODE_REQUEST_FAILED_EVENT,
  NODE_RESPONSE_FAILED_EVENT,
  handleRequest,
  internalError,
} from '../index.ts';
import type { RequestHandler } from '../index.ts';
import { consoleLogger } from '../infrastructure/index.ts';

const HEADER_PAIR_SIZE = 2;

const LOCAL_REQUEST_ORIGIN = 'http://localhost';

const PATH_PREFIX = '/';

export const ERROR_EVENT = 'error';

function toRequest(message: IncomingMessage): Request {
  if (!message.url?.startsWith(PATH_PREFIX) || !message.method) {
    throw new Error('Unsupported request target');
  }

  const headers = new Headers();

  for (let index = 0; index < message.rawHeaders.length; index += HEADER_PAIR_SIZE) {
    headers.append(message.rawHeaders[index], message.rawHeaders[index + 1]);
  }

  const method = message.method;

  const init: RequestInit & { duplex?: 'half' } = { headers, method };

  if (method !== HttpMethodEnum.GET && method !== HttpMethodEnum.HEAD) {
    const iterator = message[Symbol.asyncIterator]();

    init.body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        const result = await iterator.next();

        if (result.done) {
          controller.close();
          return;
        }

        const chunk: unknown = result.value;

        if (!(chunk instanceof Uint8Array)) {
          throw new TypeError('Expected a binary request body');
        }

        controller.enqueue(chunk);
      },

      cancel() {
        message.destroy();
      },
    });

    init.duplex = 'half';
  }

  return new Request(`${LOCAL_REQUEST_ORIGIN}${message.url}`, init);
}

async function writeResponse(outgoing: ServerResponse, response: Response): Promise<void> {
  outgoing.statusCode = response.status;

  response.headers.forEach((value, name) => {
    if (name !== HttpHeaderEnum.SET_COOKIE) outgoing.setHeader(name, value);
  });

  const cookies = response.headers.getSetCookie();

  if (cookies.length > 0) outgoing.setHeader(HttpHeaderEnum.SET_COOKIE, cookies);

  if (response.body === null) {
    outgoing.end();

    return;
  }

  // Piece by piece and no faster than the client reads, so a download is never held in memory as
  // a whole. A client that leaves ends the reading, which closes what the body was read from.
  await pipeline(Readable.from(response.body), outgoing);
}

export function createNodeServer(
  handler: RequestHandler = handleRequest,
  logger: Logger = consoleLogger,
): Server {
  return createServer((incoming, outgoing) => {
    outgoing.on(ERROR_EVENT, () => logger.error(NODE_RESPONSE_FAILED_EVENT));

    void (async () => {
      try {
        await writeResponse(
          outgoing,
          await handler(toRequest(incoming), {
            clientAddress: incoming.socket.remoteAddress ?? null,
          }),
        );
      } catch {
        logger.error(NODE_REQUEST_FAILED_EVENT);

        if (outgoing.headersSent) {
          outgoing.destroy();

          return;
        }

        try {
          for (const name of outgoing.getHeaderNames()) {
            outgoing.removeHeader(name);
          }

          await writeResponse(outgoing, internalError());
        } catch {
          logger.error(NODE_RESPONSE_FAILED_EVENT);

          outgoing.destroy();
        }
      }
    })();
  });
}
