import { describe, expect, it, vi } from 'vitest';

import { createHandler, handleRequest } from './handler.ts';

describe('API boundary', () => {
  it('returns the shared health response', async () => {
    const response = await handleRequest(
      new Request('http://localhost/api/v1/health'),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { status: 'ok' } });
  });

  it('returns a safe error for unknown routes', async () => {
    const response = await handleRequest(
      new Request('http://localhost/unknown'),
    );

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'Resource not found.',
        requestId: response.headers.get('x-request-id'),
      },
    });
    expect(response.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('returns a safe error and logs an event when the use case fails', async () => {
    const logger = { error: vi.fn(), info: vi.fn() };
    const handler = createHandler(() => {
      throw new Error('secret internal details');
    }, logger);
    const response = await handler(
      new Request('http://localhost/api/v1/health'),
    );

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error.',
        requestId: response.headers.get('x-request-id'),
      },
    });
    expect(logger.error).toHaveBeenCalledExactlyOnceWith('api.request.failed');
  });
});
