// Synthetic, hand-written protocol cases for tests only. Not market data.
import { comparisonResponseSchema, statusResponseSchema } from '@stock-compare/core/comparison-api';
import { addDays, daysBetween } from '@stock-compare/core/dates';
import { errorResponseSchema } from '@stock-compare/core/errors';
import {
  listingResponseSchema,
  listingSearchResponseSchema,
} from '@stock-compare/core/listings-api';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from './app.ts';
import { RequestBudget } from './budget.ts';
import { catalogue } from './catalogue.ts';
import { createEcbSource, type FxSource } from './ecb.ts';
import type { Fetch } from './upstream.ts';
import type { PriceSource } from './tiingo.ts';

function syntheticPrices(): PriceSource & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    adjustedCloses(ticker, from, to) {
      calls.push(ticker);
      const rows = [];
      let value = 10 + ticker.length;
      for (let d = from; d <= to; d = addDays(d, 1)) {
        const weekday = new Date(`${d}T00:00:00Z`).getUTCDay();
        if (weekday === 0 || weekday === 6) continue;
        rows.push({ date: d, adjClose: value });
        value *= 1.001;
      }
      return Promise.resolve(rows);
    },
  };
}

const post = (app: ReturnType<typeof createApp>, body: unknown) =>
  app.request('/v1/comparisons', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Stock-Compare': '1' },
    body: JSON.stringify(body),
  });

const body = {
  listingIds: ['XNAS:NVDA', 'XNYS:TSM'],
  from: '2024-01-01',
  to: '2024-06-28',
};

describe('catalogue', () => {
  it('holds verified stocks, ADRs and benchmark ETFs with unique IDs', () => {
    expect(catalogue.length).toBeGreaterThanOrEqual(20);
    expect(new Set(catalogue.map((e) => e.listing.id)).size).toBe(catalogue.length);
    expect(catalogue.map((e) => e.listing.symbol)).not.toContain('AZN');
    expect(catalogue.find((e) => e.listing.symbol === 'BRK.B')?.tiingoTicker).toBe('brk-b');
    expect(catalogue.find((e) => e.listing.symbol === 'TSM')?.listing.instrumentType).toBe('adr');
  });
});

describe('GET /v1/listings', () => {
  it('ranks exact ticker matches first and searches issuer names', async () => {
    const app = createApp();
    const exact = listingSearchResponseSchema.parse(
      await (await app.request('/v1/listings?q=v')).json(),
    );
    expect(exact.listings[0]?.id).toBe('XNYS:V');
    const byName = listingSearchResponseSchema.parse(
      await (await app.request('/v1/listings?q=semiconductor')).json(),
    );
    expect(byName.listings.map((l) => l.id)).toEqual(['XNYS:TSM']);
  });

  it('offers three fund trackers and supports benchmark IDs in a comparison', async () => {
    const app = createApp({ prices: syntheticPrices() });
    const page = listingSearchResponseSchema.parse(
      await (await app.request('/v1/listings?q=benchmark')).json(),
    );
    const listingIds = page.listings.map((l) => l.id);
    expect(listingIds).toEqual(['XNAS:ONEQ', 'XNAS:QQQ', 'ARCX:SPY']);
    expect(page.listings.every((l) => l.instrumentType === 'benchmark_etf')).toBe(true);
    const result = comparisonResponseSchema.parse(
      await (await post(app, { ...body, listingIds })).json(),
    );
    expect(result.series).toHaveLength(3);
  });

  it('filters by exchange and pages with a cursor', async () => {
    const app = createApp();
    const first = listingSearchResponseSchema.parse(
      await (await app.request('/v1/listings?exchange=XNYS')).json(),
    );
    expect(first.listings.every((l) => l.exchange === 'XNYS')).toBe(true);
    const all = listingSearchResponseSchema.parse(await (await app.request('/v1/listings')).json());
    expect(all.listings).toHaveLength(20);
    expect(all.nextCursor).toBe('20');
    const second = listingSearchResponseSchema.parse(
      await (await app.request('/v1/listings?cursor=20')).json(),
    );
    expect(second.listings.length).toBe(all.catalogue.size - 20);
    expect(second.nextCursor).toBeNull();
  });

  it('rejects unknown query parameters and returns listing details', async () => {
    const app = createApp();
    const bad = await app.request('/v1/listings?q=a&sort=x');
    expect(bad.status).toBe(400);
    expect(errorResponseSchema.parse(await bad.json()).code).toBe('invalid_request');

    const detail = await app.request('/v1/listings/XNAS:ANT');
    expect(listingResponseSchema.parse(await detail.json()).listing.name).toContain('Anthropic');
    expect((await app.request('/v1/listings/XNAS:ZZZZ')).status).toBe(404);
  });
});

describe('POST /v1/comparisons', () => {
  it('returns a validated comparison with provenance and the remaining budget', async () => {
    const prices = syntheticPrices();
    const app = createApp({ prices, budget: new RequestBudget({ perHour: 10, perDay: 100 }) });
    const response = await post(app, body);
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const result = comparisonResponseSchema.parse(await response.json());
    expect(prices.calls).toEqual(['nvda', 'tsm']);
    expect(result.series.map((s) => s.points[0]?.value)).toEqual([100, 100]);
    expect(result.provenance.map((p) => p.source)).toEqual(['tiingo']);
    expect(result.budget).toMatchObject({ hourRemaining: 8, dayRemaining: 98 });
  });

  it('converts through ECB rates when a base currency is chosen', async () => {
    const euroRates = vi.fn<FxSource['euroRates']>((_currencies, from, to) => {
      const rates = [];
      for (let d = addDays(from, -4); d <= to; d = addDays(d, 1)) {
        rates.push({ currency: 'USD', date: d, unitsPerEuro: 1.1 });
        rates.push({ currency: 'JPY', date: d, unitsPerEuro: 160 });
      }
      return Promise.resolve(rates);
    });
    const app = createApp({ prices: syntheticPrices(), fx: { euroRates } });
    const result = comparisonResponseSchema.parse(
      await (await post(app, { ...body, currency: 'JPY' })).json(),
    );
    expect(euroRates).toHaveBeenCalledWith(['USD', 'JPY'], body.from, body.to);
    expect(result.basis.label).toBe('Converted to JPY');
    expect(result.provenance.map((p) => p.source)).toEqual(['tiingo', 'ecb']);
  });

  it('loads a Max-range AUD comparison when ECB cannot serve the whole range at once', async () => {
    const fixDates = ['2026-12-11', '2026-12-14'];
    const prices: PriceSource = {
      adjustedCloses: () =>
        Promise.resolve(fixDates.map((date, i) => ({ date, adjClose: 10 + i }))),
    };
    const ranges: { start: string; end: string }[] = [];
    const fetchImpl: Fetch = (input) => {
      const url = new URL(input instanceof Request ? input.url : input);
      const start = url.searchParams.get('startPeriod') ?? '';
      const end = url.searchParams.get('endPeriod') ?? '';
      ranges.push({ start, end });
      // Simulate the provider failing on a single multi-decade query.
      if (daysBetween(start, end) >= 1_826) {
        return Promise.resolve(new Response(null, { status: 504 }));
      }
      const lines = fixDates
        .filter((date) => start <= date && date <= end)
        .flatMap((date) => [`USD,${date},1.25`, `AUD,${date},2`]);
      return Promise.resolve(
        lines.length > 0
          ? new Response(['CURRENCY,TIME_PERIOD,OBS_VALUE', ...lines].join('\n'))
          : new Response(null, { status: 404 }),
      );
    };
    const app = createApp({ prices, fx: createEcbSource(fetchImpl) });
    const response = await post(app, {
      listingIds: ['XNAS:AAPL', 'XNAS:TSLA', 'XNAS:NVDA'],
      from: '1990-01-01',
      to: '2026-12-15',
      mode: 'common-overlap',
      currency: 'AUD',
    });

    expect(response.status).toBe(200);
    const result = comparisonResponseSchema.parse(await response.json());
    expect(result.basis.label).toBe('Converted to AUD');
    expect(result.series.map((s) => s.points.map((point) => point.fxFixDate))).toEqual(
      Array.from({ length: 3 }, () => fixDates),
    );
    expect(ranges).toHaveLength(6);
    expect(ranges[0]?.start).toBe('1999-01-04');
    expect(ranges.at(-1)?.end).toBe('2026-12-15');
    expect(ranges.slice(1).map((range) => range.start)).toEqual(
      ranges.slice(0, -1).map((range) => addDays(range.end, 1)),
    );
  });

  it('refuses an over-budget comparison before any upstream call', async () => {
    const prices = syntheticPrices();
    const app = createApp({ prices, budget: new RequestBudget({ perHour: 3, perDay: 100 }) });
    expect((await post(app, body)).status).toBe(200);
    const refused = await post(app, body);
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get('Retry-After'))).toBeGreaterThan(0);
    const error = errorResponseSchema.parse(await refused.json());
    expect(error).toMatchObject({
      code: 'provider_budget_exhausted',
      requiredRequests: 2,
      budget: { hourRemaining: 1 },
    });
    expect(prices.calls).toHaveLength(2);
  });

  it('validates the body and names invalid fields without values', async () => {
    const app = createApp({ prices: syntheticPrices() });
    const bad = await post(app, { ...body, listingIds: ['XNAS:NVDA', 'XNAS:NVDA'], to: 'soon' });
    expect(bad.status).toBe(400);
    const error = errorResponseSchema.parse(await bad.json());
    expect(error.fields).toEqual(expect.arrayContaining(['listingIds', 'to']));

    const notJson = await app.request('/v1/comparisons', { method: 'POST', body: '{' });
    expect(notJson.status).toBe(400);

    const unknown = await post(app, { ...body, listingIds: ['XNAS:NVDA', 'XNAS:ZZZZ'] });
    expect(unknown.status).toBe(404);
    expect(errorResponseSchema.parse(await unknown.json()).fields).toEqual(['listingIds.1']);
  });

  it('reports a missing provider and upstream failures with typed codes', async () => {
    const unconfigured = await post(createApp(), body);
    expect(unconfigured.status).toBe(503);
    expect(errorResponseSchema.parse(await unconfigured.json()).code).toBe(
      'provider_not_configured',
    );

    const failing: PriceSource = {
      adjustedCloses: () => Promise.reject(new Error('secret upstream detail')),
    };
    const failed = await post(createApp({ prices: failing }), body);
    expect(failed.status).toBe(503);
    const text = await failed.text();
    expect(text).not.toContain('secret');
    expect(errorResponseSchema.parse(JSON.parse(text)).code).toBe('upstream_unavailable');
  });
});

describe('GET /v1/status and CORS', () => {
  it('reports provider configuration and budget without data', async () => {
    const app = createApp({ prices: syntheticPrices() });
    const status = statusResponseSchema.parse(await (await app.request('/v1/status')).json());
    expect(status.priceProvider).toMatchObject({ configured: true, budget: { resetsAt: null } });
  });

  it('allows only configured origins', async () => {
    const app = createApp({ corsOrigins: ['http://localhost:8081'] });
    const allowed = await app.request('/v1/status', {
      headers: { Origin: 'http://localhost:8081' },
    });
    expect(allowed.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:8081');
    const denied = await app.request('/v1/status', { headers: { Origin: 'https://evil.example' } });
    expect(denied.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
});

describe('AUD Max', () => {
  it('matches USD dates and switches from direct USD per AUD to ECB cross rates', async () => {
    const dates = ['1990-01-02', '1998-12-31', '1999-01-04', '2026-12-24'];
    const prices: PriceSource = {
      adjustedCloses: () =>
        Promise.resolve(dates.map((date) => ({ date, close: 60, adjClose: 50 }))),
    };
    const rates = vi.fn(() =>
      Promise.resolve(dates.slice(0, 2).map((date) => ({ date, usdPerAud: 0.8 }))),
    );
    const fx: FxSource = {
      euroRates: () =>
        Promise.resolve(
          dates.slice(2).flatMap((date) => [
            { date, currency: 'USD', unitsPerEuro: 1.2 },
            { date, currency: 'AUD', unitsPerEuro: 1.8 },
          ]),
        ),
    };
    const app = createApp({ prices, fx, rba: { rates } });
    const run = async (currency: string, from = '1990-01-01', to = '2026-12-27') =>
      comparisonResponseSchema.parse(
        await (
          await post(app, { listingIds: ['XNAS:AAPL', 'XNAS:MSFT'], currency, from, to })
        ).json(),
      );
    const usd = await run('USD');
    await run('EUR');
    await run('AUD', '1999-01-04');
    expect(rates).not.toHaveBeenCalled();
    const aud = await run('AUD');
    expect(aud.window).toEqual(usd.window);
    expect(aud.window?.commonStart).toBe('1990-01-02');
    expect(aud.provenance.map((p) => p.source)).toEqual(['tiingo', 'rba', 'ecb']);
    expect(rates).toHaveBeenCalledTimes(1);
    for (const s of aud.series) {
      expect(s.points[0]?.close).toBeCloseTo(75);
      expect(s.points[2]?.close).toBeCloseTo(90);
      expect(s.metrics?.totalReturn).toBeCloseTo(0.2);
    }
    expect((await run('AUD', '1990-01-01', '1998-12-31')).provenance.map((p) => p.source)).toEqual([
      'tiingo',
      'rba',
    ]);
  });
});
it('shares comparison admission across routers before charging calls and releases on failure', async () => {
  let reject!: (reason: Error) => void;
  const block = new Promise<never>((_, fail) => {
    reject = fail;
  });
  const prices = { adjustedCloses: vi.fn(() => block) };
  const budget = new RequestBudget({ perHour: 45, perDay: 950 });
  const apps = Array.from({ length: 12 }, () => createApp({ prices, budget }));
  const pending = apps.map((app) => Promise.resolve(post(app, body)));
  await vi.waitFor(() => expect(prices.adjustedCloses).toHaveBeenCalledTimes(4));
  const before = budget.snapshot();
  expect((await post(createApp({ prices, budget }), body)).status).toBe(503);
  expect(budget.snapshot()).toEqual(before);
  reject(new Error('synthetic failure'));
  await Promise.all(pending);
  expect((await post(createApp({ prices: syntheticPrices() }), body)).status).toBe(200);
});

it('checks origin, marker and media type before consuming provider quota', async () => {
  const prices = syntheticPrices();
  const budget = new RequestBudget({ perHour: 45, perDay: 950 });
  const initial = budget.snapshot();
  const origin = 'http://localhost:8081';
  const app = createApp({ prices, budget, corsOrigins: [origin] });
  const headers = { 'Content-Type': 'application/json', 'X-Stock-Compare': '1', Origin: origin };
  const send = (h: Record<string, string>) =>
    app.request('/v1/comparisons', { method: 'POST', headers: h, body: JSON.stringify(body) });
  for (const h of [
    { ...headers, Origin: 'https://example.org' },
    { ...headers, Origin: 'null' },
    { ...headers, 'Content-Type': 'text/plain' },
    { ...headers, 'X-Stock-Compare': '' },
  ]) {
    expect((await send(h)).status).toBe(400);
  }
  expect(prices.calls).toEqual([]);
  expect(budget.snapshot()).toEqual(initial);
  expect((await send(headers)).status).toBe(200);
});
