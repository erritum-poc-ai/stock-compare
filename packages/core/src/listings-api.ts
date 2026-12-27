import { z } from 'zod';
import { civilDateSchema } from './dates.ts';

export const exchangeMicSchema = z.enum(['XNAS', 'XNYS', 'ARCX']);
export type ExchangeMic = z.infer<typeof exchangeMicSchema>;

export const exchangeNames: Record<ExchangeMic, string> = {
  XNAS: 'Nasdaq',
  ARCX: 'NYSE Arca',
  XNYS: 'New York Stock Exchange',
};

/** Stable listing identity: venue MIC plus display symbol, e.g. `XNAS:NVDA`. */
export const listingIdSchema = z
  .string()
  .max(20)
  .regex(/^(XNAS|XNYS|ARCX):[A-Z][A-Z0-9.]{0,9}$/, 'Expected an ID such as XNAS:NVDA');
export type ListingId = z.infer<typeof listingIdSchema>;

export const instrumentTypeSchema = z.enum(['common_stock', 'adr', 'benchmark_etf']);
export type InstrumentType = z.infer<typeof instrumentTypeSchema>;

export const instrumentTypeLabels: Record<InstrumentType, string> = {
  common_stock: 'Common stock',
  adr: 'ADR',
  benchmark_etf: 'Benchmark ETF',
};

/** Official evidence for the listing's instrument type and venue. */
export const listingEvidenceSchema = z.strictObject({
  source: z.literal('sec_edgar'),
  cik: z.string().regex(/^\d{1,10}$/),
  form: z.string().min(1).max(20),
  filedOn: civilDateSchema,
  securityTitle: z.string().min(1).max(200),
  url: z.url({ protocol: /^https$/, hostname: /^www\.sec\.gov$/ }),
});

/** A catalogue listing as the API returns it. Provider identities stay on the server. */
export const listingSchema = z.strictObject({
  id: listingIdSchema,
  symbol: z.string().min(1).max(10),
  name: z.string().min(1).max(200),
  exchange: exchangeMicSchema,
  exchangeName: z.string().min(1),
  instrumentType: instrumentTypeSchema,
  quoteCurrency: z.literal('USD'),
  calendar: z.strictObject({ id: z.string(), version: z.string() }),
  evidence: z.union([
    listingEvidenceSchema,
    z.strictObject({
      source: z.literal('fund_issuer'),
      url: z.url({ protocol: /^https$/, hostname: /^www\.(ssga|invesco|fidelity)\.com$/ }),
      index: z.string().min(1),
      availableFrom: civilDateSchema,
    }),
  ]),
});
export type Listing = z.infer<typeof listingSchema>;

export const listingSearchQuerySchema = z.strictObject({
  q: z.string().trim().max(60).optional(),
  exchange: exchangeMicSchema.optional(),
  cursor: z
    .string()
    .regex(/^\d{1,4}$/)
    .optional(),
});

export const listingSearchResponseSchema = z.strictObject({
  listings: z.array(listingSchema).max(50),
  nextCursor: z.string().nullable(),
  catalogue: z.strictObject({ version: z.string(), size: z.number().int().nonnegative() }),
});
export type ListingSearchResponse = z.infer<typeof listingSearchResponseSchema>;

export const listingResponseSchema = z.strictObject({ listing: listingSchema });
