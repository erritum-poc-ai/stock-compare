import { z } from 'zod';
import { civilDateSchema } from './dates.ts';
import { budgetSchema } from './errors.ts';
import { baseCurrencySchema } from './fx.ts';
import { listingIdSchema, listingSchema } from './listings-api.ts';

export const maxListingsPerComparison = 10;

export const comparisonModeSchema = z.enum(['common-start', 'common-overlap']);
export type ComparisonMode = z.infer<typeof comparisonModeSchema>;

/**
 * `POST /v1/comparisons` body. The same schema parses share links, so the URL
 * and the API cannot drift apart.
 */
export const comparisonRequestSchema = z
  .strictObject({
    listingIds: z
      .array(listingIdSchema)
      .min(1)
      .max(maxListingsPerComparison)
      .refine((ids) => new Set(ids).size === ids.length, 'Listings must be distinct'),
    from: civilDateSchema,
    to: civilDateSchema,
    mode: comparisonModeSchema.default('common-start'),
    currency: baseCurrencySchema.default('USD'),
  })
  .refine((body) => body.from <= body.to, { message: 'from must not be after to', path: ['to'] });
export type ComparisonRequest = z.infer<typeof comparisonRequestSchema>;
export type ComparisonRequestInput = z.input<typeof comparisonRequestSchema>;

export const warningCodeSchema = z.enum([
  /** The listing has no observations in the requested range. */
  'no_observations',
  /** The shared window is empty; `listingId` names the limiting listing. */
  'empty_common_window',
  /** The series is anchored after the common start (offset in coverage). */
  'anchor_after_common_start',
  /** The series continues past the common end; metrics stop there. */
  'extends_beyond_common_end',
  /** Expected sessions are missing; the line breaks and those returns are excluded. */
  'data_gaps',
  /** Some dates predate the verified session calendar, so gaps there are not detected. */
  'calendar_unverified',
  /** Some sessions use an FX fix from an earlier day. */
  'fx_rate_carried',
  /** Some sessions have no FX fix within the carry window and are left out. */
  'fx_rate_missing',
  /** Common overlap only dropped observations that not every listing has. */
  'overlap_dropped_observations',
]);
export type WarningCode = z.infer<typeof warningCodeSchema>;

export const warningSchema = z.strictObject({
  code: warningCodeSchema,
  listingId: listingIdSchema.optional(),
  count: z.number().int().nonnegative().optional(),
});
export type ComparisonWarning = z.infer<typeof warningSchema>;

const ratio = z.number().finite();

export const seriesMetricsSchema = z.strictObject({
  startDate: civilDateSchema,
  endDate: civilDateSchema,
  observations: z.number().int().positive(),
  totalReturn: ratio.nullable(),
  cagr: ratio.nullable(),
  volatility: ratio.nonnegative().nullable(),
  maxDrawdown: z
    .strictObject({ value: ratio.max(0), peakDate: civilDateSchema, troughDate: civilDateSchema })
    .nullable(),
  bestSession: z.strictObject({ date: civilDateSchema, value: ratio }).nullable(),
  worstSession: z.strictObject({ date: civilDateSchema, value: ratio }).nullable(),
  bestMonth: z.strictObject({ month: z.string().regex(/^\d{4}-\d{2}$/), value: ratio }).nullable(),
  worstMonth: z.strictObject({ month: z.string().regex(/^\d{4}-\d{2}$/), value: ratio }).nullable(),
  excludedReturns: z.number().int().nonnegative(),
});
export type SeriesMetricsResponse = z.infer<typeof seriesMetricsSchema>;

/**
 * One plotted observation. `value` is the base-100 total-return index.
 * `gapBefore` breaks the line: an expected session before this point is missing.
 */
export const chartPointSchema = z.strictObject({
  date: civilDateSchema,
  value: z.number().finite().positive(),
  // Split-adjusted session close in the selected currency, absent on older servers.
  close: z.number().finite().positive().optional(),
  gapBefore: z.boolean(),
  afterCommonEnd: z.boolean(),
  fxFixDate: civilDateSchema.optional(),
});
export type ChartPoint = z.infer<typeof chartPointSchema>;

export const coverageSchema = z.strictObject({
  firstDate: civilDateSchema.nullable(),
  lastDate: civilDateSchema.nullable(),
  observations: z.number().int().nonnegative(),
  gaps: z.number().int().nonnegative(),
  anchorDate: civilDateSchema.nullable(),
  anchorOffsetDays: z.number().int().nonnegative(),
});

export const comparisonSeriesSchema = z.strictObject({
  listing: listingSchema,
  coverage: coverageSchema,
  points: z.array(chartPointSchema),
  metrics: seriesMetricsSchema.nullable(),
});
export type ComparisonSeries = z.infer<typeof comparisonSeriesSchema>;

export const provenanceSchema = z.strictObject({
  source: z.enum(['tiingo', 'ecb', 'rba']),
  retrievedAt: z.iso.datetime(),
  attribution: z.strictObject({ text: z.string(), url: z.url() }),
});

/** Versioned, renderer-independent comparison result (chart spec, table and metrics). */
export const comparisonResponseSchema = z.strictObject({
  version: z.literal(1),
  request: z.strictObject({
    listingIds: z.array(listingIdSchema),
    from: civilDateSchema,
    to: civilDateSchema,
    mode: comparisonModeSchema,
    currency: baseCurrencySchema,
  }),
  basis: z.strictObject({
    currency: baseCurrencySchema,
    kind: z.enum(['as_traded', 'converted']),
    indexBase: z.literal(100),
    label: z.string(),
  }),
  window: z.strictObject({ commonStart: civilDateSchema, commonEnd: civilDateSchema }).nullable(),
  series: z.array(comparisonSeriesSchema).max(maxListingsPerComparison),
  warnings: z.array(warningSchema),
  provenance: z.array(provenanceSchema),
  budget: budgetSchema,
});
export type ComparisonResponse = z.infer<typeof comparisonResponseSchema>;

export const statusResponseSchema = z.strictObject({
  priceProvider: z.strictObject({
    source: z.literal('tiingo'),
    configured: z.boolean(),
    budget: budgetSchema,
  }),
  catalogue: z.strictObject({ version: z.string(), size: z.number().int().nonnegative() }),
});
export type StatusResponse = z.infer<typeof statusResponseSchema>;
