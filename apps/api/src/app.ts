import { randomUUID } from 'node:crypto';
import { usEquityCalendar } from '@stock-compare/core/calendar';
import { buildComparison } from '@stock-compare/core/comparison';
import {
  type ComparisonResponse,
  comparisonRequestSchema,
  comparisonResponseSchema,
  statusResponseSchema,
} from '@stock-compare/core/comparison-api';
import { type ErrorResponse, errorResponseSchema } from '@stock-compare/core/errors';
import { ecbStartFor, supportsRba } from '@stock-compare/core/fx';
import { healthResponseSchema } from '@stock-compare/core/health-api';
import {
  listingIdSchema,
  listingResponseSchema,
  listingSearchQuerySchema,
  listingSearchResponseSchema,
} from '@stock-compare/core/listings-api';
import { type Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import type { z } from 'zod';
import { RequestBudget } from './budget.ts';
import {
  type CatalogueEntry,
  catalogue,
  catalogueVersion,
  findListing,
  searchListings,
} from './catalogue.ts';
import type { FxSource } from './ecb.ts';
import type { RbaSource } from './rba.ts';
import type { PriceSource } from './tiingo.ts';

interface RequestLog {
  event: 'http_request';
  requestId: string;
  status: number;
  durationMs: number;
}

export interface AppOptions {
  logRequest?: (entry: RequestLog) => void;
  /** Live price source; absent when no Tiingo token is configured. */
  prices?: PriceSource;
  fx?: FxSource;
  rba?: RbaSource;
  budget?: RequestBudget;
  corsOrigins?: readonly string[];
  now?: () => Date;
}

type Env = { Variables: { requestId: string } };

/** Concurrent upstream requests per comparison. */
const upstreamConcurrency = 3;
// Shared by every router in this process. Admit before charging the hourly budget.
let comparisons = 0;
const comparisonLimit = 2;
const waiting = new Set<() => void>();
function admit(): boolean | Promise<boolean> {
  if (comparisons < comparisonLimit) {
    comparisons++;
    return true;
  }
  if (waiting.size >= 10) return false;
  return new Promise<boolean>((resolve) => {
    const start = () => {
      clearTimeout(timer);
      resolve(true);
    };
    const timer = setTimeout(() => {
      waiting.delete(start);
      resolve(false);
    }, 15000);
    waiting.add(start);
  });
}
function release() {
  const next = waiting.values().next().value;
  if (next) {
    waiting.delete(next);
    next();
  } else comparisons--;
}

const attribution = {
  tiingo: { text: 'Data sourced by Tiingo', url: 'https://www.tiingo.com' },
  rba: {
    text: 'Source: Reserve Bank of Australia (historical daily quotes), converted by Stock Compare',
    url: 'https://www.rba.gov.au/statistics/historical-data.html',
  },
  ecb: {
    text: 'Source: European Central Bank; converted by Stock Compare',
    url: 'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html',
  },
} as const;

export function createApp(options: AppOptions = {}) {
  const budget = options.budget ?? new RequestBudget({ perHour: 45, perDay: 950 });
  const now = options.now ?? (() => new Date());
  const app = new Hono<Env>();

  app.use('*', async (context, next) => {
    const requestId = randomUUID();
    const startedAt = performance.now();
    context.set('requestId', requestId);
    context.header('X-Request-Id', requestId);
    context.header('Cache-Control', 'no-store');
    await next();
    options.logRequest?.({
      event: 'http_request',
      requestId,
      status: context.res.status,
      durationMs: Math.round(performance.now() - startedAt),
    });
  });

  if (options.corsOrigins?.length) {
    app.use(
      '*',
      cors({
        origin: [...options.corsOrigins],
        allowMethods: ['GET', 'POST'],
        allowHeaders: ['Content-Type', 'X-Stock-Compare'],
        exposeHeaders: ['X-Request-Id', 'Retry-After'],
        maxAge: 600,
      }),
    );
  }

  const fail = (
    context: Context<Env>,
    status: 400 | 404 | 429 | 500 | 503,
    body: Omit<ErrorResponse, 'requestId'>,
  ) =>
    context.json(
      errorResponseSchema.parse({ ...body, requestId: context.get('requestId') }),
      status,
    );

  const invalid = (context: Context<Env>, error: z.ZodError) =>
    fail(context, 400, {
      code: 'invalid_request',
      fields: [...new Set(error.issues.map((issue) => issue.path.join('.') || '(body)'))].slice(
        0,
        20,
      ),
    });

  app.get('/healthz', (context) => context.json(healthResponseSchema.parse({ status: 'ok' })));

  app.get('/v1/status', (context) =>
    context.json(
      statusResponseSchema.parse({
        priceProvider: {
          source: 'tiingo',
          configured: Boolean(options.prices),
          budget: budget.snapshot(),
        },
        catalogue: { version: catalogueVersion, size: catalogue.length },
      }),
    ),
  );

  app.get('/v1/listings', (context) => {
    const query = listingSearchQuerySchema.safeParse(context.req.query());
    if (!query.success) return invalid(context, query.error);
    const page = searchListings({ ...query.data, offset: Number(query.data.cursor ?? '0') });
    return context.json(
      listingSearchResponseSchema.parse({
        ...page,
        catalogue: { version: catalogueVersion, size: catalogue.length },
      }),
    );
  });

  app.get('/v1/listings/:listingId', (context) => {
    const id = listingIdSchema.safeParse(context.req.param('listingId'));
    if (!id.success) return invalid(context, id.error);
    const entry = findListing(id.data);
    if (!entry) return fail(context, 404, { code: 'listing_not_found' });
    return context.json(listingResponseSchema.parse({ listing: entry.listing }));
  });

  app.post(
    '/v1/comparisons',
    async (context, next) => {
      const origin = context.req.header('Origin');
      const content = context.req.header('Content-Type')?.split(';')[0].trim().toLowerCase();
      if (
        (origin !== undefined && !options.corsOrigins?.includes(origin)) ||
        content !== 'application/json' ||
        context.req.header('X-Stock-Compare') !== '1'
      ) {
        return fail(context, 400, { code: 'invalid_request', fields: ['(headers)'] });
      }
      await next();
    },
    bodyLimit({
      maxSize: 4096,
      onError: (context) =>
        fail(context as Context<Env>, 400, { code: 'invalid_request', fields: ['(body)'] }),
    }),
    async (context) => {
      let raw: unknown;
      try {
        raw = await context.req.json();
      } catch {
        return fail(context, 400, { code: 'invalid_request', fields: ['(body)'] });
      }
      const parsed = comparisonRequestSchema.safeParse(raw);
      if (!parsed.success) return invalid(context, parsed.error);
      const request = parsed.data;

      const entries: CatalogueEntry[] = [];
      const unknown: string[] = [];
      request.listingIds.forEach((id, i) => {
        const entry = findListing(id);
        if (entry) entries.push(entry);
        else unknown.push(`listingIds.${i}`);
      });
      if (unknown.length > 0)
        return fail(context, 404, { code: 'listing_not_found', fields: unknown });

      const { prices, fx } = options;
      if (!prices || (request.currency !== 'USD' && !fx)) {
        return fail(context, 503, { code: 'provider_not_configured' });
      }

      // One Tiingo request per listing; refuse before any upstream call (D21).
      if (!(await admit())) {
        context.header('Retry-After', '2');
        return fail(context, 503, { code: 'upstream_unavailable', budget: budget.snapshot() });
      }

      try {
        const reservation = budget.reserve(entries.length);
        if (!reservation.ok) {
          context.header('Retry-After', String(reservation.retryAfterSeconds));
          return fail(context, 429, {
            code: 'provider_budget_exhausted',
            budget: reservation.budget,
            requiredRequests: entries.length,
          });
        }

        const retrievedAt = now().toISOString();
        try {
          const [observations, euroRates, australianRates] = await Promise.all([
            mapLimit(entries, upstreamConcurrency, (entry) =>
              prices.adjustedCloses(entry.tiingoTicker, request.from, request.to),
            ),
            request.currency === 'USD' || !fx
              ? Promise.resolve([])
              : fx.euroRates(['USD', request.currency], request.from, request.to),
            supportsRba(request.currency) &&
            request.from < ecbStartFor(request.currency) &&
            options.rba
              ? options.rba.rates(request.from, request.to, request.currency)
              : Promise.resolve([]),
          ]);
          const result = buildComparison(
            request,
            entries.map((entry, i) => ({
              listing: entry.listing,
              observations: observations[i] ?? [],
            })),
            usEquityCalendar,
            [...euroRates, ...australianRates],
          );
          const provenance: ComparisonResponse['provenance'] = [
            { source: 'tiingo', retrievedAt, attribution: attribution.tiingo },
          ];
          if (australianRates.length > 0)
            provenance.push({ source: 'rba', retrievedAt, attribution: attribution.rba });
          if (request.currency !== 'USD' && request.to >= ecbStartFor(request.currency)) {
            provenance.push({ source: 'ecb', retrievedAt, attribution: attribution.ecb });
          }
          return context.json(
            comparisonResponseSchema.parse({ ...result, provenance, budget: budget.snapshot() }),
          );
        } catch {
          // Upstream detail stays out of the response and the logs (A2).
          return fail(context, 503, { code: 'upstream_unavailable', budget: budget.snapshot() });
        }
      } finally {
        release();
      }
    },
  );

  app.notFound((context) => fail(context, 404, { code: 'not_found' }));
  app.onError((_error, context) => fail(context, 500, { code: 'internal_error' }));

  return app;
}

async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  task: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await task(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
