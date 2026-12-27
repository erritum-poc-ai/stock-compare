import { z } from 'zod';
import { addDays, type CivilDate } from './dates.ts';

/**
 * Base currencies the comparison can be expressed in: USD (as traded), EUR, and
 * every currency the ECB published a euro reference rate for on 2026-12-14.
 * A currency the ECB later stops publishing shows gaps, never invented rates.
 */
export const baseCurrencies = [
  'USD',
  'EUR',
  'AUD',
  'BRL',
  'CAD',
  'CHF',
  'CNY',
  'CZK',
  'DKK',
  'GBP',
  'HKD',
  'HUF',
  'IDR',
  'ILS',
  'INR',
  'ISK',
  'JPY',
  'KRW',
  'MXN',
  'MYR',
  'NOK',
  'NZD',
  'PHP',
  'PLN',
  'RON',
  'SEK',
  'SGD',
  'THB',
  'TRY',
  'ZAR',
] as const;

export const baseCurrencySchema = z.enum(baseCurrencies);
export type BaseCurrency = z.infer<typeof baseCurrencySchema>;

/** ECB reference rates: units of `currency` per 1 EUR on `date`. */
export interface EuroReferenceRate {
  currency: string;
  date: CivilDate;
  unitsPerEuro: number;
}

export const rbaSeries = {
  JPY: 'FXRJY',
  GBP: 'FXRUKPS',
  CHF: 'FXRSF',
  NZD: 'FXRNZD',
  CAD: 'FXRCD',
  HKD: 'FXRHKD',
  SGD: 'FXRSD',
  MYR: 'FXRMR',
  KRW: 'FXRSKW',
  IDR: 'FXRIR',
  CNY: 'FXRCR',
} as const;
export function supportsRba(currency: string) {
  return currency === 'AUD' || Object.hasOwn(rbaSeries, currency);
}

/** RBA FXRUSD is quoted in US dollars per Australian dollar. */
export interface AustralianReferenceRate {
  date: CivilDate;
  usdPerAud: number;
  unitsPerAud?: Partial<Record<keyof typeof rbaSeries, number>>;
}
export type ReferenceRate = EuroReferenceRate | AustralianReferenceRate;
export const firstEcbDate = '1999-01-04';
export const ecbStartFor = (currency: string) => (currency === 'CNY' ? '2000-01-13' : firstEcbDate);

/** A conversion rate for one equity session, from a specific fix. */
export interface SessionRate {
  rate: number;
  fixDate: CivilDate;
  carried: boolean;
}

/** Fixes older than this many calendar days are not carried forward (ADR 0003). */
export const maxCarryDays = 4;

/**
 * Uses same-day RBA cross rates for early sessions and ECB cross rates otherwise.
 *
 * `rate = (to per EUR) / (from per EUR)`; EUR legs use 1. A session uses the fix
 * on its date, else the latest fix within the previous {@link maxCarryDays}
 * calendar days (flagged as carried). Both legs must come from the same fix.
 */
export function createRateLookup(
  from: string,
  to: string,
  rates: readonly ReferenceRate[],
): (date: CivilDate) => SessionRate | undefined {
  const historical = new Map<CivilDate, number>();
  const byDate = new Map<CivilDate, Map<string, number>>();
  for (const rate of rates) {
    if ('usdPerAud' in rate) {
      if (
        from === 'USD' &&
        supportsRba(to) &&
        rate.date < ecbStartFor(to) &&
        Number.isFinite(rate.usdPerAud) &&
        rate.usdPerAud > 0
      ) {
        const target = to === 'AUD' ? 1 : rate.unitsPerAud?.[to as keyof typeof rbaSeries];
        if (target && target > 0 && Number.isFinite(target))
          historical.set(rate.date, target / rate.usdPerAud);
      }
      continue;
    }
    if (!(rate.unitsPerEuro > 0) || !Number.isFinite(rate.unitsPerEuro)) continue;
    let day = byDate.get(rate.date);
    if (!day) {
      day = new Map();
      byDate.set(rate.date, day);
    }
    day.set(rate.currency, rate.unitsPerEuro);
  }

  const leg = (day: Map<string, number>, currency: string) =>
    currency === 'EUR' ? 1 : day.get(currency);

  return (date) => {
    for (let back = 0; back <= maxCarryDays; back += 1) {
      const fixDate = addDays(date, -back);
      const direct = historical.get(fixDate);
      if (direct !== undefined) return { rate: direct, fixDate, carried: back > 0 };
      const day = byDate.get(fixDate);
      if (!day) continue;
      const fromPerEuro = leg(day, from);
      const toPerEuro = leg(day, to);
      if (fromPerEuro === undefined || toPerEuro === undefined) continue;
      return { rate: toPerEuro / fromPerEuro, fixDate, carried: back > 0 };
    }
    return undefined;
  };
}
