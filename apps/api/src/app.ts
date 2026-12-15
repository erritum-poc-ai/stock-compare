import { randomUUID } from 'node:crypto';
import { errorResponseSchema, healthResponseSchema } from '@stock-compare/core/health-api';
import { Hono } from 'hono';

interface RequestLog {
  event: 'http_request';
  requestId: string;
  status: number;
  durationMs: number;
}

export function createApp(logRequest?: (entry: RequestLog) => void) {
  const app = new Hono<{ Variables: { requestId: string } }>();

  app.use('*', async (context, next) => {
    const requestId = randomUUID();
    const startedAt = performance.now();
    context.set('requestId', requestId);
    context.header('X-Request-Id', requestId);
    context.header('Cache-Control', 'no-store');
    await next();
    logRequest?.({
      event: 'http_request',
      requestId,
      status: context.res.status,
      durationMs: Math.round(performance.now() - startedAt),
    });
  });

  app.get('/healthz', (context) => context.json(healthResponseSchema.parse({ status: 'ok' })));

  app.notFound((context) =>
    context.json(
      errorResponseSchema.parse({ code: 'not_found', requestId: context.get('requestId') }),
      404,
    ),
  );
  app.onError((_error, context) =>
    context.json(
      errorResponseSchema.parse({ code: 'internal_error', requestId: context.get('requestId') }),
      500,
    ),
  );

  return app;
}
