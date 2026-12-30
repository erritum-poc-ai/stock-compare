// Synthetic, hand-written protocol cases for tests only. Not market data.
import { describe, expect, it, vi } from 'vitest';
import { RequestBudget } from './budget.ts';
import { loadConfig } from './config.ts';
import { createEcbSource, parseEcbCsv } from './ecb.ts';
import { createTiingoSource } from './tiingo.ts';
import { type Fetch, getBytes, UpstreamError } from './upstream.ts';

const token = 'a'.repeat(40);

function fakeFetch(response: () => Response) {
  return vi.fn<Fetch>(() => Promise.resolve(response()));
}

describe('RequestBudget', () => {
  it('counts rolling hourly and daily windows and reports when they free up', () => {
    let now = Date.parse('2026-12-15T10:00:00Z');
    const budget = new RequestBudget({ perHour: 5, perDay: 8 }, () => now);
    expect(budget.snapshot()).toEqual({ hourRemaining: 5, dayRemaining: 8, resetsAt: null });

    expect(budget.reserve(4).ok).toBe(true);
    now += 30 * 60_000;
    const refused = budget.reserve(2);
    expect(refused).toMatchObject({ ok: false, retryAfterSeconds: 30 * 60 });
    expect(refused.budget).toEqual({
      hourRemaining: 1,
      dayRemaining: 4,
      resetsAt: '2026-12-15T11:00:00.000Z',
    });

    now += 31 * 60_000;
    expect(budget.reserve(4).ok).toBe(true);
    // The hour window has room, but the day window allows none.
    now += 61 * 60_000;
    expect(budget.snapshot()).toMatchObject({ hourRemaining: 5, dayRemaining: 0 });
    expect(budget.reserve(1)).toMatchObject({ ok: false });
    expect(budget.snapshot().resetsAt).toBe('2026-12-16T10:00:00.000Z');
  });
});

describe('Tiingo adapter', () => {
  it('sends the token in a header, keeps the date and adjClose, and sorts', async () => {
    const fetchImpl = fakeFetch(() =>
      Response.json([
        { date: '2024-01-03T00:00:00.000Z', splitFactor: 1, close: 2, adjClose: 1.5, volume: 1 },
        { date: '2024-01-02T00:00:00.000Z', splitFactor: 1, close: 1, adjClose: 1.25, volume: 1 },
      ]),
    );
    const rows = await createTiingoSource(token, fetchImpl).adjustedCloses(
      'brk-b',
      '2024-01-01',
      '2024-01-31',
    );
    expect(rows).toEqual([
      { date: '2024-01-02', close: 1, adjClose: 1.25 },
      { date: '2024-01-03', close: 2, adjClose: 1.5 },
    ]);
    const [input, init] = fetchImpl.mock.calls[0] ?? [];
    const url = (input as URL).href;
    expect(url).toBe(
      'https://api.tiingo.com/tiingo/daily/brk-b/prices?startDate=2024-01-01&endDate=2024-01-31&resampleFreq=daily&format=json',
    );
    expect(url).not.toContain(token);
    expect(init).toMatchObject({ redirect: 'error', headers: { Authorization: `Token ${token}` } });
  });

  it('chains forward and reverse splits on earlier closes only and leaves dividend adjustments intact', async () => {
    const source = createTiingoSource(
      token,
      fakeFetch(() =>
        Response.json([
          { date: '2024-01-03T00:00:00Z', close: 20, adjClose: 38, splitFactor: 4 },
          { date: '2024-01-02T00:00:00Z', close: 80, adjClose: 38, splitFactor: 1 },
          { date: '2024-01-05T00:00:00Z', close: 38, adjClose: 38, splitFactor: 0.5 },
          { date: '2024-01-04T00:00:00Z', close: 19, adjClose: 38, splitFactor: 1 },
        ]),
      ),
    );
    const rows = await source.adjustedCloses('abc', '2024-01-02', '2024-01-05');
    expect(rows.map((r) => r.close)).toEqual([40, 40, 38, 38]);
    expect(rows.map((r) => r.adjClose)).toEqual([38, 38, 38, 38]);
  });

  it('rejects invalid rows, duplicate dates and error statuses', async () => {
    const source = (body: unknown, status = 200) =>
      createTiingoSource(
        token,
        fakeFetch(() => Response.json(body, { status })),
      ).adjustedCloses('nvda', '2024-01-01', '2024-01-31');
    await expect(
      source([{ date: '2024-01-02T00:00:00.000Z', splitFactor: 1, close: 1, adjClose: -1 }]),
    ).rejects.toThrow(UpstreamError);
    const day = { date: '2024-01-02T00:00:00.000Z', splitFactor: 1, close: 1, adjClose: 1 };
    await expect(source([{ ...day, splitFactor: 0 }])).rejects.toThrow(UpstreamError);
    await expect(source([day, day])).rejects.toThrow(UpstreamError);
    await expect(source({ detail: 'nope' }, 404)).rejects.toMatchObject({ status: 404 });
    await expect(
      createTiingoSource(
        token,
        fakeFetch(() => Response.json([])),
      ).adjustedCloses('../x', '2024-01-01', '2024-01-02'),
    ).rejects.toThrow(UpstreamError);
  });

  it('enforces the response size cap', async () => {
    const big = 'x'.repeat(17 * 1024 * 1024);
    const source = createTiingoSource(
      token,
      fakeFetch(() => new Response(big)),
    );
    await expect(source.adjustedCloses('nvda', '2024-01-01', '2024-01-02')).rejects.toMatchObject({
      reason: 'too_large',
    });
  });
});

describe('ECB adapter', () => {
  const csv = [
    'KEY,FREQ,CURRENCY,CURRENCY_DENOM,EXR_TYPE,EXR_SUFFIX,TIME_PERIOD,OBS_VALUE',
    'EXR.D.USD.EUR.SP00.A,D,USD,EUR,SP00,A,2024-01-02,1.25',
    'EXR.D.JPY.EUR.SP00.A,D,JPY,EUR,SP00,A,2024-01-02,',
  ].join('\n');

  it('parses data-only CSV and skips unpublished observations', () => {
    expect(parseEcbCsv(csv, new Set(['USD', 'JPY']))).toEqual([
      { currency: 'USD', date: '2024-01-02', unitsPerEuro: 1.25 },
    ]);
    expect(() => parseEcbCsv(csv, new Set(['USD']))).toThrow(UpstreamError);
  });

  it('requests both legs with a carry margin and treats 404 as no data', async () => {
    const fetchImpl = fakeFetch(() => new Response(csv));
    await createEcbSource(fetchImpl).euroRates(['USD', 'JPY'], '2024-01-05', '2024-01-31');
    expect((fetchImpl.mock.calls[0]?.[0] as URL | undefined)?.href).toBe(
      'https://data-api.ecb.europa.eu/service/data/EXR/D.USD+JPY.EUR.SP00.A?startPeriod=2024-01-01&endPeriod=2024-01-31&format=csvdata&detail=dataonly',
    );
    const empty = createEcbSource(fakeFetch(() => new Response('No results', { status: 404 })));
    expect(await empty.euroRates(['USD'], '2024-01-01', '2024-01-02')).toEqual([]);
  });
});

describe('loadConfig', () => {
  it('applies defaults and never echoes secret values in errors', () => {
    expect(loadConfig({})).toMatchObject({
      host: '127.0.0.1',
      port: 3000,
      tiingoToken: undefined,
      budget: { perHour: 45, perDay: 950 },
      corsOrigins: ['http://localhost:8081'],
    });
    expect(loadConfig({ TIINGO_API_TOKEN: token }).tiingoToken).toBe(token);
    expect(() => loadConfig({ TIINGO_API_TOKEN: 'not a token!' })).toThrow(
      /TIINGO_API_TOKEN\b(?!.*not a token)/,
    );
    expect(() => loadConfig({ TIINGO_HOURLY_BUDGET: '60' })).toThrow(/TIINGO_HOURLY_BUDGET/);
    expect(() => loadConfig({ CORS_ALLOWED_ORIGINS: 'http://a.example/path' })).toThrow();
  });
});
it('rejects invalid ECB dates, duplicates, descending rows and oversized records', () => {
  const header = 'CURRENCY,TIME_PERIOD,OBS_VALUE\n';
  for (const lines of [
    'USD,2024-01-01,1\nUSD,2024-01-01,1',
    'USD,2024-01-02,1\nUSD,2024-01-01,1',
    'USD,2024-01-03,1',
    'x'.repeat(1025),
  ]) {
    expect(() => parseEcbCsv(header + lines, new Set(['USD']), '2024-01-01', '2024-01-02')).toThrow(
      UpstreamError,
    );
  }
});
it('bounds process-wide provider concurrency and reserved capacity', async () => {
  for (const [count, maxBytes] of [
    [8, 6 * 1024 * 1024],
    [16, 1024],
  ]) {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const client = vi.fn<Fetch>(async () => {
      await gate;
      return new Response(new Uint8Array(maxBytes));
    });
    const request = {
      url: new URL('https://example.org'),
      allowedOrigin: 'https://example.org',
      headers: {},
      source: 'tiingo' as const,
      timeoutMs: 20000,
      maxBytes,
    };
    const pending = Array.from({ length: count }, () => getBytes(client, request));
    await expect(getBytes(client, request)).rejects.toMatchObject({ reason: 'too_large' });
    expect(client).toHaveBeenCalledTimes(count);
    release();
    for (const bytes of await Promise.all(pending)) expect(bytes?.length).toBe(maxBytes);
  }
});
