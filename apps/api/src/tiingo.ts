import type { AdjustedClose } from '@stock-compare/core/comparison';
import type { CivilDate } from '@stock-compare/core/dates';
import { z } from 'zod';
import { type Fetch, getText, UpstreamError } from './upstream.ts';

const origin = 'https://api.tiingo.com';

/** Tiingo EOD rows; other documented fields (open, close, volume…) are ignored. */
const pricesSchema = z
  .array(
    z.object({
      // Tiingo stamps each session with its date at midnight UTC.
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}T00:00:00/),
      adjClose: z.number().finite().positive(),
    }),
  )
  .max(20_000);

export interface PriceSource {
  /** Adjusted closes for one ticker over an inclusive date range, oldest first. */
  adjustedCloses(ticker: string, from: CivilDate, to: CivilDate): Promise<AdjustedClose[]>;
}

/**
 * Live Tiingo end-of-day adapter (Starter rights profile, D20). Each call is
 * exactly one upstream request; results are returned to the caller and never
 * stored, cached or logged.
 */
export function createTiingoSource(token: string, fetchImpl: Fetch = fetch): PriceSource {
  return {
    async adjustedCloses(ticker, from, to) {
      if (!/^[a-z0-9-]{1,12}$/.test(ticker)) throw new UpstreamError('tiingo', 'invalid');
      const url = new URL(`/tiingo/daily/${ticker}/prices`, origin);
      url.search = new URLSearchParams({
        startDate: from,
        endDate: to,
        resampleFreq: 'daily',
        format: 'json',
      }).toString();
      const text = await getText(fetchImpl, {
        source: 'tiingo',
        url,
        headers: { Authorization: `Token ${token}`, Accept: 'application/json' },
        allowedOrigin: origin,
        timeoutMs: 20_000,
        maxBytes: 16 * 1024 * 1024,
      });

      let rows: z.infer<typeof pricesSchema>;
      try {
        rows = pricesSchema.parse(JSON.parse(text ?? '[]'));
      } catch {
        throw new UpstreamError('tiingo', 'invalid');
      }
      const closes = rows.map((row) => ({ date: row.date.slice(0, 10), adjClose: row.adjClose }));
      closes.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      for (let i = 1; i < closes.length; i += 1) {
        if (closes[i]?.date === closes[i - 1]?.date) throw new UpstreamError('tiingo', 'invalid');
      }
      return closes;
    },
  };
}
