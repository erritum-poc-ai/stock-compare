import { comparisonResponseSchema } from '@stock-compare/core/comparison-api';
import { errorResponseSchema } from '@stock-compare/core/errors';
import assert from 'node:assert/strict';
import { availableParallelism, platform } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { catalogue } from '../src/catalogue.ts';
import { startFixture } from './local-stress-fixture.ts';

const small = {
  listingIds: ['XNAS:AAPL', 'XNAS:TSLA', 'XNAS:NVDA'],
  from: '2025-12-15',
  to: '2026-12-15',
  currency: 'USD',
  mode: 'common-start',
};
const large = {
  ...small,
  listingIds: catalogue.slice(0, 10).map((entry) => entry.listing.id),
  from: '1990-01-01',
  currency: 'AUD',
  mode: 'common-overlap',
};

type Fixture = Awaited<ReturnType<typeof startFixture>>;

async function compare(fixture: Fixture, body = small) {
  const response = await fetch(`${fixture.url}/v1/comparisons`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Stock-Compare': '1' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  const raw: unknown = await response.json();
  return response.ok
    ? { status: response.status, data: comparisonResponseSchema.parse(raw) }
    : {
        status: response.status,
        error: errorResponseSchema.parse(raw),
        retry: response.headers.get('Retry-After'),
      };
}

async function exercise() {
  console.log(
    JSON.stringify({
      node: process.version,
      platform: platform(),
      logicalCpus: availableParallelism(),
    }),
  );
  const fixture = await startFixture();
  try {
    const search = await fetch(`${fixture.url}/v1/listings?q=nvda`);
    assert.equal(search.status, 200);
    assert.match(await search.text(), /XNAS:NVDA/);
    const wide = await compare(fixture, large);
    assert.equal(wide.status, 200);
    assert.ok(wide.data);
    assert.equal(wide.data.series.length, 10);
    assert.ok(wide.data.series.every((series) => series.points.length > 6_000));
    assert.equal(
      fixture.stats.pricePeak,
      3,
      'one comparison has at most three concurrent price calls',
    );
    assert.equal(fixture.stats.fxPeak, 3, 'one comparison has at most three concurrent FX calls');
    const before = fixture.stats.priceCalls;
    assert.equal(
      (await compare(fixture, { ...large, listingIds: [...large.listingIds, 'XNAS:NVDA'] })).status,
      400,
    );
    assert.equal(fixture.stats.priceCalls, before);
    fixture.setFault('status');
    const unavailable = await compare(fixture);
    assert.equal(unavailable.status, 503);
    assert.equal(unavailable.error?.code, 'upstream_unavailable');
    fixture.setFault('timeout');
    const timeout = await compare(fixture, { ...small, currency: 'AUD' });
    assert.equal(timeout.status, 503);
    assert.equal(timeout.error?.code, 'upstream_unavailable');
    fixture.setFault('none');
    fixture.setDelay(120);
    assert.equal((await compare(fixture, { ...small, currency: 'AUD' })).status, 200);
    fixture.setDelay(8);
    console.log(
      'PASS: catalogue, Max/AUD, listing limit, slow provider, injected 502/timeout, and recovery',
    );
    for (const workers of [1, 4, 12]) await measure(fixture, `step-${workers}`, workers, 60, small);
    await measure(fixture, 'max-aud-burst', 6, 6, large);
    await measure(fixture, 'sustained-12s', 8, 1440, small, 12_000);
  } finally {
    await fixture.close();
  }

  const constrained = await startFixture({ hourly: 6, daily: 9 });
  try {
    const burst = await Promise.all(Array.from({ length: 12 }, () => compare(constrained)));
    assert.equal(burst.filter((response) => response.status === 200).length, 2);
    const retries = burst.filter((response) => response.status === 429);
    assert.equal(retries.length, 10);
    assert.ok(
      retries.every(
        (response) =>
          response.retry === '3600' && response.error?.code === 'provider_budget_exhausted',
      ),
    );
    assert.equal(constrained.stats.priceCalls, 6);
    constrained.advance(3_600_000);
    assert.equal((await compare(constrained)).status, 200);
    const daily = await compare(constrained);
    assert.equal(daily.status, 429);
    assert.equal(daily.retry, '82800');
    assert.equal(constrained.stats.priceCalls, 9);
    constrained.advance(82_800_000);
    assert.equal((await compare(constrained)).status, 200);
    console.log(
      'PASS: 12-request quota burst: 2 accepted / 10 expected 429, no upstream call on rejection, hourly and daily recovery',
    );
  } finally {
    await constrained.close();
  }
}

async function measure(
  fixture: Fixture,
  name: string,
  workers: number,
  count: number,
  body: typeof small,
  durationMs?: number,
) {
  let next = 0;
  const latencies: number[] = [];
  let unexpected = 0;
  let timeouts = 0;
  const started = performance.now();
  const initialCpu = process.cpuUsage();
  let sampleTime = started;
  let sampleCpu = initialCpu;
  let peakRss = process.memoryUsage.rss();
  let peakCpu = 0;
  fixture.stats.pricePeak = 0;
  fixture.stats.fxPeak = 0;
  const sample = () => {
    const now = performance.now();
    const cpu = process.cpuUsage(sampleCpu);
    const elapsed = now - sampleTime;
    if (elapsed >= 25) peakCpu = Math.max(peakCpu, (cpu.user + cpu.system) / elapsed / 10);
    peakRss = Math.max(peakRss, process.memoryUsage.rss());
    sampleTime = now;
    sampleCpu = process.cpuUsage();
  };
  const timer = setInterval(sample, 50);
  try {
    await Promise.all(
      Array.from({ length: workers }, async () => {
        while (
          next++ < count &&
          (durationMs === undefined || performance.now() - started < durationMs)
        ) {
          const requestStarted = performance.now();
          try {
            if ((await compare(fixture, body)).status !== 200) unexpected += 1;
          } catch (error) {
            if (error instanceof DOMException && error.name === 'TimeoutError') timeouts += 1;
            else unexpected += 1;
          } finally {
            latencies.push(performance.now() - requestStarted);
          }
          if (durationMs !== undefined) await delay(80);
        }
      }),
    );
  } finally {
    clearInterval(timer);
    sample();
  }
  const elapsed = performance.now() - started;
  const cpu = process.cpuUsage(initialCpu);
  latencies.sort((a, b) => a - b);
  const percentile = (p: number) => Math.round(latencies[Math.ceil(p * latencies.length) - 1] ?? 0);
  console.log(
    JSON.stringify({
      workload: name,
      workers,
      requests: latencies.length,
      rps: +((latencies.length / elapsed) * 1_000).toFixed(1),
      p50Ms: percentile(0.5),
      p95Ms: percentile(0.95),
      unexpected,
      timeouts,
      processRssMiB: Math.round(peakRss / 1024 ** 2),
      meanPercentOfCore: Math.round((cpu.user + cpu.system) / elapsed / 10),
      peakSamplePercentOfCore: Math.round(peakCpu),
      pricePeak: fixture.stats.pricePeak,
      fxPeak: fixture.stats.fxPeak,
    }),
  );
  assert.equal(unexpected + timeouts, 0, `${name} has unexpected failures`);
  assert.ok(fixture.stats.pricePeak <= 3 * workers);
  assert.ok(fixture.stats.fxPeak <= 3 * workers);
}

const mode = process.argv[2];
if (mode === '--web') {
  const fixture = await startFixture({ port: 3918, webRoot: '../client/dist', failAntOnce: true });
  console.log(`Synthetic web fixture: ${fixture.url}`);
} else if (mode === undefined) {
  await exercise();
} else {
  throw new Error('Expected no arguments or --web');
}
