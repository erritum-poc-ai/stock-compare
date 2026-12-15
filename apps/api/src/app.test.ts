import { errorResponseSchema, healthResponseSchema } from '@stock-compare/core/health-api';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from './app.ts';

const requestIdPattern = /^[a-f0-9-]{36}$/;

describe('scaffold API', () => {
  it('reports liveness and logs the server-generated request ID', async () => {
    const logRequest = vi.fn();
    const app = createApp({ logRequest });
    const response = await app.request('/healthz', { headers: { 'X-Request-Id': 'untrusted-id' } });
    const requestId = response.headers.get('X-Request-Id');
    const body: unknown = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(healthResponseSchema.parse(body)).toEqual({ status: 'ok' });
    expect(requestId).toMatch(requestIdPattern);
    expect(logRequest).toHaveBeenCalledTimes(1);
    expect(logRequest.mock.calls[0]?.[0]).toMatchObject({
      event: 'http_request',
      requestId,
      status: 200,
    });
  });

  it('returns a typed 404 without reflecting the request path', async () => {
    const response = await createApp().request('/not-a-route?untrusted=value');
    const body: unknown = await response.json();

    expect(response.status).toBe(404);
    expect(errorResponseSchema.parse(body)).toEqual({
      code: 'not_found',
      requestId: response.headers.get('X-Request-Id'),
    });
  });
});
