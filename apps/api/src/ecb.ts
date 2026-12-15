import { addDays, type CivilDate } from '@stock-compare/core/dates';
import { type EuroReferenceRate, maxCarryDays } from '@stock-compare/core/fx';
import { type Fetch, getText, UpstreamError } from './upstream.ts';

const origin = 'https://data-api.ecb.europa.eu';
const firstReferenceDate = '1999-01-04';
// The ECB can time out on a single multi-decade query. Bound each request to
// roughly five years and limit the number of concurrent requests per comparison.
const daysPerRequest = 1_826;
const concurrentRequests = 3;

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

      // There are no ECB euro reference rates before 1999 or for future dates.
      const today = new Date().toISOString().slice(0, 10);
      const end = to < today ? to : today;
      let start = from <= firstReferenceDate ? firstReferenceDate : addDays(from, -maxCarryDays);
      if (start < firstReferenceDate) start = firstReferenceDate;

      const rates: EuroReferenceRate[] = [];
      const wantedSet = new Set(wanted);
      while (start <= end) {
        const batch: Promise<EuroReferenceRate[]>[] = [];
        while (batch.length < concurrentRequests && start <= end) {
          const limit = addDays(start, daysPerRequest - 1);
          const through = end < limit ? end : limit;
          batch.push(fetchRates(fetchImpl, wantedSet, start, through));
          start = addDays(through, 1);
        }
        for (const rows of await Promise.all(batch)) {
          for (const rate of rows) rates.push(rate);
        }
      }
      return rates;
    },
  };
}

async function fetchRates(
  fetchImpl: Fetch,
  currencies: ReadonlySet<string>,
  from: CivilDate,
  to: CivilDate,
): Promise<EuroReferenceRate[]> {
  const url = new URL(`/service/data/EXR/D.${[...currencies].join('+')}.EUR.SP00.A`, origin);
  url.search = new URLSearchParams({
    startPeriod: from,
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
  return text === undefined ? [] : parseEcbCsv(text, currencies);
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
