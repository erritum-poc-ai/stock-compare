import {
  type ComparisonRequest,
  comparisonResponseSchema,
  statusResponseSchema,
} from '@stock-compare/core/comparison-api';
import { healthResponseSchema } from '@stock-compare/core/health-api';
import { listingSearchResponseSchema } from '@stock-compare/core/listings-api';
import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { startFixture } from './local-stress-fixture.ts';

const request = {
  listingIds: ['XNAS:AAPL', 'XNAS:NVDA'],
  from: '2026-12-07',
  to: '2026-12-11',
  mode: 'common-start',
  currency: 'USD',
} satisfies ComparisonRequest;

const fixture = await startFixture({ port: 3918, webRoot: '../client/dist' });
try {
  const get = (path: string, init?: RequestInit) => {
    const url = new URL(path, fixture.url);
    assert.equal(url.origin, fixture.url, 'smoke requests must stay on loopback');
    return fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(5_000) });
  };
  const index = await get('/');
  assert.equal(index.status, 200, 'build the web export before running this smoke');
  assert.match(index.headers.get('content-type') ?? '', /text\/html/);
  const html = await index.text();
  assert.match(html, /<script\b[^>]*\bsrc="\/_expo\/static\/js\/web\/entry-[^"\s]+\.js"/i);
  // Expo can inline the API URL in a lazily loaded route chunk instead of the entry script.
  const bundlePath = '/_expo/static/js/web';
  const chunks = (await readdir(`../client/dist${bundlePath}`)).filter((name) =>
    name.endsWith('.js'),
  );
  let hasFixtureUrl = false;
  for (const chunk of chunks) {
    const asset = await get(`${bundlePath}/${encodeURIComponent(chunk)}`);
    assert.equal(asset.status, 200, chunk);
    assert.match(asset.headers.get('content-type') ?? '', /javascript/);
    if ((await asset.text()).includes(fixture.url)) hasFixtureUrl = true;
  }
  assert.ok(hasFixtureUrl, `rebuild with EXPO_PUBLIC_API_URL=${fixture.url}`);

  const health = await get('/healthz');
  assert.equal(health.status, 200);
  assert.deepEqual(healthResponseSchema.parse(await health.json()), { status: 'ok' });

  const status = await get('/v1/status');
  assert.equal(status.status, 200);
  assert.equal(statusResponseSchema.parse(await status.json()).priceProvider.configured, true);

  const search = await get('/v1/listings?q=nvda');
  assert.equal(search.status, 200);
  const listings = listingSearchResponseSchema.parse(await search.json());
  assert.ok(listings.listings.some(({ id }) => id === 'XNAS:NVDA'));

  const response = await get('/v1/comparisons', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Stock-Compare': '1' },
    body: JSON.stringify(request),
  });
  assert.equal(response.status, 200);
  assert.ok(response.headers.get('x-request-id'));
  const result = comparisonResponseSchema.parse(await response.json());
  assert.deepEqual(result.request, request);
  assert.deepEqual(result.window, { commonStart: request.from, commonEnd: request.to });
  assert.deepEqual(
    result.series.map(({ listing }) => listing.id),
    request.listingIds,
  );
  for (const { points, metrics } of result.series) {
    assert.deepEqual(
      points.map(({ date }) => date),
      ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'],
    );
    assert.equal(points[0]?.value, 100);
    assert.ok(metrics?.totalReturn && metrics.totalReturn > 0);
  }
  assert.equal(fixture.stats.priceCalls, 2);
  assert.equal(fixture.stats.fxCalls, 0);
  console.log('PASS: Expo export, API health and listing search, two synthetic USD series');
} finally {
  await fixture.close();
}
