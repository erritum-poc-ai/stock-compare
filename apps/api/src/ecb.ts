import { addDays, type CivilDate } from '@stock-compare/core/dates';
import { type EuroReferenceRate, maxCarryDays } from '@stock-compare/core/fx';
import { type Fetch, getText, UpstreamError } from './upstream.ts';

const origin = 'https://data-api.ecb.europa.eu';

export interface FxSource {
  /** ECB euro reference rates for `currencies` (excluding EUR) covering the range. */
  euroRates(
    currencies: readonly string[],
    from: CivilDate,
    to: CivilDate,
  ): Promise<EuroReferenceRate[]>;
}

/**
 * ECB EXR daily reference rates (`D.<ccy>.EUR.SP00.A`) as CSV. The range starts
 * {@link maxCarryDays} days early so the first sessions can carry a prior fix.
 */
export function createEcbSource(fetchImpl: Fetch = fetch): FxSource {
  return {
    async euroRates(currencies, from, to) {
      const wanted = currencies.filter((c) => c !== 'EUR');
      if (wanted.length === 0) return [];
      if (!wanted.every((c) => /^[A-Z]{3}$/.test(c))) throw new UpstreamError('ecb', 'invalid');

      const url = new URL(`/service/data/EXR/D.${wanted.join('+')}.EUR.SP00.A`, origin);
      url.search = new URLSearchParams({
        startPeriod: addDays(from, -maxCarryDays),
        endPeriod: to,
        format: 'csvdata',
        detail: 'dataonly',
      }).toString();
      const text = await getText(fetchImpl, {
        source: 'ecb',
        url,
        headers: { Accept: 'text/csv' },
        allowedOrigin: origin,
        timeoutMs: 20_000,
        maxBytes: 32 * 1024 * 1024,
        // The ECB API answers 404 when the range has no observations.
        emptyStatuses: [404],
      });
      return text === undefined ? [] : parseEcbCsv(text, new Set(wanted));
    },
  };
}

/** Parses `detail=dataonly` CSV, whose fields contain no quotes or commas. */
export function parseEcbCsv(text: string, currencies: ReadonlySet<string>): EuroReferenceRate[] {
  const [header, ...lines] = text.trim().split(/\r?\n/);
  const columns = header?.split(',') ?? [];
  const currency = columns.indexOf('CURRENCY');
  const date = columns.indexOf('TIME_PERIOD');
  const value = columns.indexOf('OBS_VALUE');
  if (currency < 0 || date < 0 || value < 0) throw new UpstreamError('ecb', 'invalid');

  const rates: EuroReferenceRate[] = [];
  for (const line of lines) {
    const fields = line.split(',');
    const code = fields[currency] ?? '';
    const day = fields[date] ?? '';
    const unitsPerEuro = Number(fields[value]);
    if (!currencies.has(code) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
      throw new UpstreamError('ecb', 'invalid');
    }
    // Blank or NaN observations mean "not published", which stays a gap.
    if (Number.isFinite(unitsPerEuro) && unitsPerEuro > 0)
      rates.push({ currency: code, date: day, unitsPerEuro });
  }
  return rates;
}
