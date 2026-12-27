import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { usEquityCalendar } from '@stock-compare/core/calendar';
import { addDays, isoWeekday } from '@stock-compare/core/dates';
import { Hono } from 'hono';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { createApp } from '../src/app.ts';
import { RequestBudget } from '../src/budget.ts';
import { createEcbSource } from '../src/ecb.ts';
import { createTiingoSource } from '../src/tiingo.ts';
import type { Fetch } from '../src/upstream.ts';

export async function startFixture({
  port = 0,
  webRoot = '',
  hourly = 5_000,
  daily = 5_000,
  failAntOnce = false,
} = {}) {
  let clock = Date.parse('2026-12-15T12:00:00Z');
  const budget = new RequestBudget({ perHour: hourly, perDay: daily }, () => clock);
  const payloads = new Map<string, string>();
  const stats = { priceCalls: 0, fxCalls: 0, priceActive: 0, fxActive: 0, pricePeak: 0, fxPeak: 0 };
  let fault: 'none' | 'timeout' | 'status' = 'none';
  let delayMs = 8;
  let failAnt = failAntOnce;

  const fixtureFetch: Fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const prices = url.origin === 'https://api.tiingo.com';
    if (!prices && url.origin !== 'https://data-api.ecb.europa.eu') {
      throw new Error('Unexpected upstream URL in offline fixture');
    }
    if (prices) {
      stats.priceCalls += 1;
      stats.priceActive += 1;
      stats.pricePeak = Math.max(stats.pricePeak, stats.priceActive);
    } else {
      stats.fxCalls += 1;
      stats.fxActive += 1;
      stats.fxPeak = Math.max(stats.fxPeak, stats.fxActive);
    }
    try {
      const failing = prices && failAnt && url.pathname.includes('/ant/');
      if (failing) failAnt = false;
      await delay(delayMs);
      if (!prices && fault === 'timeout')
        throw new DOMException('Synthetic timeout', 'TimeoutError');
      if (failing || (prices && fault === 'status')) return new Response(null, { status: 502 });
      let payload = payloads.get(url.href);
      if (payload === undefined) {
        const from = url.searchParams.get(prices ? 'startDate' : 'startPeriod') ?? '';
        const to = url.searchParams.get(prices ? 'endDate' : 'endPeriod') ?? '';
        if (prices) {
          const ticker = url.pathname.split('/')[3] ?? '';
          const seed = ticker.split('').reduce((sum, c) => sum + c.charCodeAt(0), 0) % 31;
          const rows = [];
          const start = from < '1990-01-01' ? '1990-01-01' : from;
          for (let date = start; date <= to && date <= '2026-12-14'; date = addDays(date, 1)) {
            if (usEquityCalendar.isSession(date) ?? isoWeekday(date) <= 5) {
              rows.push({
                date: `${date}T00:00:00Z`,
                splitFactor: 1,
                close: 110 + seed + rows.length / 10,
                adjClose: 100 + seed + rows.length / 10,
              });
            }
          }
          payload = JSON.stringify(rows);
        } else {
          const currencies = (url.pathname.split('.')[1] ?? '').split('+');
          const lines = ['CURRENCY,TIME_PERIOD,OBS_VALUE'];
          for (let date = from; date <= to; date = addDays(date, 1)) {
            if (isoWeekday(date) <= 5) {
              for (const currency of currencies)
                lines.push(`${currency},${date},${currency === 'USD' ? '1.25' : '2'}`);
            }
          }
          payload = lines.join('\n');
        }
        payloads.set(url.href, payload);
      }
      return new Response(payload);
    } finally {
      if (prices) stats.priceActive -= 1;
      else stats.fxActive -= 1;
    }
  };

  const app = new Hono();
  app.route(
    '/',
    createApp({
      budget,
      now: () => new Date(clock),
      prices: createTiingoSource('fixture-only', fixtureFetch),
      fx: createEcbSource(fixtureFetch),
    }),
  );
  // Install a separate web router before the API so its JSON 404 does not handle assets.
  const web = new Hono();
  if (webRoot) {
    web.get('/', serveStatic({ path: `${webRoot}/index.html` }));
    web.get('/_expo/*', serveStatic({ root: webRoot }));
    web.get('/assets/*', serveStatic({ root: webRoot }));
  }
  web.route('/', app);
  const server = serve({ fetch: web.fetch, hostname: '127.0.0.1', port });
  await once(server, 'listening');
  const address = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${address.port}`,
    server,
    stats,
    setFault: (value: typeof fault) => {
      fault = value;
    },
    setDelay: (value: number) => {
      delayMs = value;
    },
    advance: (ms: number) => {
      clock += ms;
    },
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) reject(error);
          else resolve();
        });
      }),
  };
}
