import { addDays, civilDateSchema, daysBetween, type CivilDate } from '@stock-compare/core/dates';
import { type EuroReferenceRate, firstEcbDate, maxCarryDays } from '@stock-compare/core/fx';
import { type Fetch, getBytes, UpstreamError } from './upstream.ts';

const origin = 'https://data-api.ecb.europa.eu';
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
      let start = from <= firstEcbDate ? firstEcbDate : addDays(from, -maxCarryDays);
      if (start < firstEcbDate) start = firstEcbDate;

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
  const parser = csvParser(currencies, from, to);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const text = await getBytes(
    fetchImpl,
    {
      source: 'ecb',
      url,
      headers: { Accept: 'text/csv' },
      allowedOrigin: origin,
      timeoutMs: 20_000,
      maxBytes: 1024 + parser.limit * 256,
      // The ECB API answers 404 when the range has no observations.
      emptyStatuses: [404],
    },
    (chunk) => parser.write(decoder.decode(chunk, { stream: true })),
  );
  if (text === undefined) return [];
  parser.write(decoder.decode());
  return parser.finish();
}

export function parseEcbCsv(
  text: string,
  currencies: ReadonlySet<string>,
  from = '1999-01-04',
  to = '9999-12-31',
) {
  const parser = csvParser(currencies, from, to);
  parser.write(text);
  return parser.finish();
}

function csvParser(currencies: ReadonlySet<string>, from: CivilDate, to: CivilDate) {
  const limit = currencies.size * Math.min(daysPerRequest, daysBetween(from, to) + 1);
  const rates: EuroReferenceRate[] = [];
  const last = new Map<string, string>();
  let currency = -1,
    date = -1,
    value = -1,
    rows = 0,
    pending = '';
  function invalid(): never {
    throw new UpstreamError('ecb', 'invalid');
  }
  function accept(line: string) {
    if (line.length > 1024) invalid();
    const fields = line.trimEnd().split(',');
    if (currency < 0) {
      currency = fields.indexOf('CURRENCY');
      date = fields.indexOf('TIME_PERIOD');
      value = fields.indexOf('OBS_VALUE');
      if (currency < 0 || date < 0 || value < 0) invalid();
      return;
    }
    if (++rows > limit) invalid();
    const code = fields[currency] ?? '',
      day = fields[date] ?? '';
    if (
      !currencies.has(code) ||
      day < from ||
      day > to ||
      day <= (last.get(code) ?? '') ||
      !civilDateSchema.safeParse(day).success
    )
      invalid();
    last.set(code, day);
    const unitsPerEuro = Number(fields[value]);
    if (Number.isFinite(unitsPerEuro) && unitsPerEuro > 0)
      rates.push({ currency: code, date: day, unitsPerEuro });
  }
  return {
    limit,
    write(chunk: string) {
      let start = 0;
      for (let end = chunk.indexOf('\n'); end !== -1; end = chunk.indexOf('\n', start)) {
        if (pending.length + end - start > 1024) invalid();
        accept(pending + chunk.slice(start, end));
        pending = '';
        start = end + 1;
      }
      if (pending.length + chunk.length - start > 1024) invalid();
      pending += chunk.slice(start);
    },
    finish() {
      if (pending) accept(pending);
      if (currency < 0) invalid();
      return rates;
    },
  };
}
