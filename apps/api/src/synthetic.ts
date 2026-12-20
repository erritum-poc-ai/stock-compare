import { usEquityCalendar } from '@stock-compare/core/calendar';
import type { AdjustedClose } from '@stock-compare/core/comparison';
import { addDays, type CivilDate, isoWeekday } from '@stock-compare/core/dates';
import type { EuroReferenceRate } from '@stock-compare/core/fx';
import type { FxSource } from './ecb.ts';
import type { PriceSource } from './tiingo.ts';

const syntheticEarliestDate = '2020-01-02';
const syntheticLatestDate = '2026-12-18';

const syntheticEuroPerUnit: Readonly<Record<string, number>> = {
  USD: 1.08,
  GBP: 0.85,
  AUD: 1.65,
  CAD: 1.48,
  CHF: 0.94,
  JPY: 162.5,
  SEK: 11.3,
  NOK: 11.7,
  DKK: 7.46,
  HKD: 8.42,
  SGD: 1.45,
};

function tickerSeed(ticker: string): number {
  let sum = 0;
  for (let i = 0; i < ticker.length; i += 1) {
    sum = (sum * 31 + ticker.charCodeAt(i)) % 997;
  }
  return sum;
}

/**
 * Deterministic, zero-network synthetic price adapter for public dev demos.
 * Never imports or calls fetch, Tiingo, or any external market-data source.
 */
export function createSyntheticPriceSource(): PriceSource {
  return {
    adjustedCloses(ticker: string, from: CivilDate, to: CivilDate): Promise<AdjustedClose[]> {
      const seed = tickerSeed(ticker.toLowerCase());
      const base = 50 + (seed % 150);
      const drift = 0.00035 + (seed % 11) * 0.00005;
      const start = from < syntheticEarliestDate ? syntheticEarliestDate : from;
      const end = to > syntheticLatestDate ? syntheticLatestDate : to;

      const rows: AdjustedClose[] = [];
      let index = 0;
      for (let date = start; date <= end; date = addDays(date, 1)) {
        if (usEquityCalendar.isSession(date) ?? isoWeekday(date) <= 5) {
          const wave = Math.sin((index + seed) / 9) * 0.015;
          const adjClose = Number((base * Math.exp(drift * index + wave)).toFixed(4));
          rows.push({ date, adjClose });
          index += 1;
        }
      }
      return Promise.resolve(rows);
    },
  };
}

/**
 * Deterministic, zero-network synthetic FX adapter for public dev demos.
 * Never contacts the ECB API.
 */
export function createSyntheticFxSource(): FxSource {
  return {
    euroRates(
      currencies: readonly string[],
      from: CivilDate,
      to: CivilDate,
    ): Promise<EuroReferenceRate[]> {
      const wanted = currencies.filter((c) => c !== 'EUR');
      if (wanted.length === 0) return Promise.resolve([]);

      const start = from < syntheticEarliestDate ? syntheticEarliestDate : from;
      const end = to > syntheticLatestDate ? syntheticLatestDate : to;
      const rates: EuroReferenceRate[] = [];
      let index = 0;
      for (let date = start; date <= end; date = addDays(date, 1)) {
        if (isoWeekday(date) <= 5) {
          for (const currency of wanted) {
            const base = syntheticEuroPerUnit[currency] ?? 1.25;
            const unitsPerEuro = Number((base * (1 + Math.sin(index / 14) * 0.008)).toFixed(4));
            rates.push({ currency, date, unitsPerEuro });
          }
          index += 1;
        }
      }
      return Promise.resolve(rates);
    },
  };
}
