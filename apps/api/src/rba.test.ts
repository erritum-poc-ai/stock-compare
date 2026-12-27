import { rbaSeries } from '@stock-compare/core/fx';
import { utils, write } from '@e965/xlsx';
import { describe, it, expect, vi } from 'vitest';
import { createRbaSource, parseRbaArchive } from './rba.ts';
import { UpstreamError } from './upstream.ts';

// Synthetic workbooks only. Include an Australian closure and a missing session.
function workbook(id = 'FXRUSD'): Buffer {
  const rows: (number | string)[][] = Array.from({ length: 11 }, () => []);
  rows[5] = ['Units', 'USD'];
  rows[8] = ['Source', 'RBA'];
  rows[10] = ['Series ID', id];
  for (let i = 0; i < 1000; i++)
    rows.push([Date.UTC(1995, 0, 2 + i) / 86400000 + 25569, i === 1 ? 'Closed' : 0.75]);
  rows.push([Date.UTC(1998, 11, 31) / 86400000 + 25569, 0.65]);
  for (const [code, series] of Object.entries(rbaSeries)) {
    const index = rows[10].length;
    rows[1][index] = 'A$1=' + code;
    rows[5][index] = code;
    rows[8][index] = 'RBA';
    rows[10][index] = series;
    rows[11][index] = code === 'CAD' ? ' --' : 1.5;
  }
  const book = utils.book_new();
  utils.book_append_sheet(book, utils.aoa_to_sheet(rows), 'Data');
  return write(book, { type: 'buffer', bookType: 'xls' }) as Buffer;
}
describe('RBA daily FXRUSD', () => {
  it('reads dates in UTC, skips closures and rejects the wrong series or archive', () => {
    const rows = parseRbaArchive(workbook(), '1995-1998');
    expect(rows[0]?.unitsPerAud?.JPY).toBe(1.5);
    expect(rows[0]?.unitsPerAud?.CAD).toBeUndefined();
    expect(rows.slice(0, 2)).toMatchObject([
      { date: '1995-01-02', usdPerAud: 0.75 },
      { date: '1995-01-04', usdPerAud: 0.75 },
    ]);
    expect(() => parseRbaArchive(workbook('FXRTWI'), '1995-1998')).toThrow(UpstreamError);
    expect(() => parseRbaArchive(workbook(), '1991-1994')).toThrow(UpstreamError);
  });
  it('retries invalid files, shares concurrent downloads and retains prior fixes across New Year', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('invalid'))
      .mockResolvedValueOnce(new Response(new Uint8Array(workbook())));
    const source = createRbaSource(fetcher);
    const get = () => source.rates('1999-01-01', '2000-01-01');
    await expect(get()).rejects.toThrow(UpstreamError);
    const [rows] = await Promise.all([get(), get()]);
    expect(rows).toMatchObject([{ date: '1998-12-31', usdPerAud: 0.65 }]);
    await get();
    expect(await source.rates('1999-01-04', '2026-12-24')).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect((fetcher.mock.calls[0]?.[0] as URL | undefined)?.href).toBe(
      'https://www.rba.gov.au/statistics/tables/xls-hist/1995-1998.xls',
    );
  });
});
