import { comparisonResponseSchema, statusResponseSchema } from '@stock-compare/core/comparison-api';
import { healthResponseSchema } from '@stock-compare/core/health-api';
import { listingSearchResponseSchema } from '@stock-compare/core/listings-api';
import { describe, expect, it } from 'vitest';
import { type ApiGatewayHttpV2Event, createDevLambdaApp, createHttpV2Handler } from './lambda.ts';

function httpV2Event(
  method: string,
  path: string,
  body?: unknown,
  query = '',
): ApiGatewayHttpV2Event {
  return {
    rawPath: path,
    rawQueryString: query,
    headers: body ? { 'content-type': 'application/json' } : {},
    requestContext: {
      domainName: 'example.execute-api.ap-southeast-2.amazonaws.com',
      http: { method, path },
    },
    body: body ? JSON.stringify(body) : undefined,
    isBase64Encoded: false,
  };
}

describe('synthetic dev Lambda handler', () => {
  const invoke = createHttpV2Handler(
    createDevLambdaApp({ CORS_ALLOWED_ORIGINS: 'https://stock-compare-dev.amplifyapp.com' }),
  );

  it('serves /healthz and /v1/status via API Gateway HTTP API v2', async () => {
    const health = await invoke(httpV2Event('GET', '/healthz'));
    expect(health.statusCode).toBe(200);
    expect(healthResponseSchema.parse(JSON.parse(health.body))).toEqual({ status: 'ok' });

    const status = await invoke(httpV2Event('GET', '/v1/status'));
    expect(status.statusCode).toBe(200);
    expect(statusResponseSchema.parse(JSON.parse(status.body)).priceProvider.configured).toBe(true);
  });

  it('searches listings and compares two stocks with deterministic synthetic data', async () => {
    const search = await invoke(httpV2Event('GET', '/v1/listings', undefined, 'q=aapl'));
    expect(search.statusCode).toBe(200);
    const listings = listingSearchResponseSchema.parse(JSON.parse(search.body));
    expect(listings.listings.some((item) => item.id === 'XNAS:AAPL')).toBe(true);

    const compare = await invoke(
      httpV2Event('POST', '/v1/comparisons', {
        listingIds: ['XNAS:AAPL', 'XNAS:NVDA'],
        from: '2026-12-07',
        to: '2026-12-11',
        mode: 'common-start',
        currency: 'EUR',
      }),
    );
    expect(compare.statusCode).toBe(200);
    const result = comparisonResponseSchema.parse(JSON.parse(compare.body));
    expect(result.series).toHaveLength(2);
    expect(result.series[0]?.points[0]?.value).toBe(100);
    expect(result.series[1]?.points[0]?.value).toBe(100);
  });
});
