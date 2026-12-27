import { addDays, type CivilDate } from '@stock-compare/core/dates';
import { type AustralianReferenceRate, firstEcbDate, maxCarryDays } from '@stock-compare/core/fx';
import { read, utils } from '@e965/xlsx';
import { z } from 'zod';
import { type Fetch, getBytes, UpstreamError } from './upstream.ts';

const origin = 'https://www.rba.gov.au';
const archives = ['1987-1990', '1991-1994', '1995-1998'] as const;
type Archive = (typeof archives)[number];
const observation = z.tuple([
  z.number().int().positive(),
  z.union([z.literal('Closed'), z.number().finite().positive()]),
]);

/** Read only the RBA's Data sheet and FXRUSD column. Dates are Excel day numbers. */
export function parseRbaArchive(bytes: Buffer, period: Archive): AustralianReferenceRate[] {
  try {
    if (bytes.subarray(0, 8).toString('hex') !== 'd0cf11e0a1b11ae1') throw new Error();
    const workbook = read(bytes, {
      type: 'buffer',
      sheets: ['Data'],
      sheetRows: 1100,
      cellFormula: false,
      cellHTML: false,
      cellText: false,
    });
    const sheet = workbook.Sheets.Data;
    const metadata = sheet
      ? utils.sheet_to_json<unknown[]>(sheet, { header: 1, range: 'A1:B11', blankrows: true })
      : [];
    if (
      !sheet ||
      workbook.Workbook?.WBProps?.date1904 ||
      metadata[10]?.[0] !== 'Series ID' ||
      metadata[10]?.[1] !== 'FXRUSD' ||
      metadata[5]?.[1] !== 'USD' ||
      metadata[8]?.[1] !== 'RBA'
    )
      throw new Error();
    const rows = utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      raw: true,
      range: 'A12:B1100',
      blankrows: false,
    });
    const rates: AustralianReferenceRate[] = [];
    let last = '';
    const [start, end] = period.split('-');
    for (const row of rows) {
      const [serial, usdPerAud] = observation.parse(row.slice(0, 2));
      const date = addDays('1899-12-30', serial);
      if (date <= last || date < start + '-01-01' || date > end + '-12-31') throw new Error();
      last = date;
      if (usdPerAud !== 'Closed') rates.push({ date, usdPerAud });
    }
    if (rates.length < 950 || rates.length > 1050) throw new Error();
    return rates;
  } catch {
    throw new UpstreamError('rba', 'invalid');
  }
}

export interface RbaSource {
  rates(from: CivilDate, to: CivilDate): Promise<AustralianReferenceRate[]>;
}

export function createRbaSource(fetchImpl: Fetch = fetch): RbaSource {
  // Only the three completed public archives are cached. Retry failed downloads.
  const cache = new Map<Archive, Promise<AustralianReferenceRate[]>>();
  async function download(period: Archive) {
    const bytes = await getBytes(fetchImpl, {
      source: 'rba',
      url: new URL('/statistics/tables/xls-hist/' + period + '.xls', origin),
      allowedOrigin: origin,
      headers: { Accept: 'application/vnd.ms-excel, application/octet-stream' },
      timeoutMs: 15000,
      maxBytes: 1024 * 1024,
    });
    if (!bytes) throw new UpstreamError('rba', 'invalid');
    return parseRbaArchive(bytes, period);
  }
  return {
    async rates(from, to) {
      if (from >= firstEcbDate) return [];
      const start = addDays(from, -maxCarryDays);
      const needed = archives.filter(
        (period) => period.slice(0, 4) <= to.slice(0, 4) && period.slice(5) >= start.slice(0, 4),
      );
      const batches = await Promise.all(
        needed.map((period) => {
          let batch = cache.get(period);
          if (!batch) {
            batch = download(period).catch((error: unknown) => {
              cache.delete(period);
              throw error;
            });
            cache.set(period, batch);
          }
          return batch;
        }),
      );
      return batches.flat().filter((r) => r.date >= start && r.date <= to);
    },
  };
}
