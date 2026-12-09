import { handleRequest } from './handler.ts';
import { workerRequestContext } from './infrastructure/cloudflare/index.ts';

export default {
  fetch(request: Request): Promise<Response> {
    return handleRequest(request, workerRequestContext(request));
  },
};
