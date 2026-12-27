import { usEquityCalendar } from '@stock-compare/core/calendar';
import {
  exchangeNames,
  type ExchangeMic,
  type InstrumentType,
  type Listing,
  listingSchema,
} from '@stock-compare/core/listings-api';

/** A verified listing plus its server-only provider identity. */
export interface CatalogueEntry {
  listing: Listing;
  tiingoTicker: string;
}

/**
 * Version of the verified catalogue. Each row was checked on 2026-12-15:
 *
 * - Instrument type, class title and venue from the issuer's latest SEC annual
 *   report (10-K or 20-F) cover-page Section 12(b) table, or the 8-A12B
 *   registration for a new listing.
 * - Provider identity from Tiingo's documented supported-tickers dataset: the
 *   same ticker on the same exchange, quoted in USD, with a single active row.
 *
 * Excluded during review: AZN (its ADSs were replaced by directly listed
 * ordinary shares on 2026-02-02) and TTE (two Tiingo rows for one ticker).
 */
export const catalogueVersion = '2026-12-27';

type Row = [
  symbol: string,
  name: string,
  exchange: ExchangeMic,
  type: InstrumentType,
  cik: string,
  form: string,
  filedOn: string,
  accession: string,
  securityTitle: string,
];

// prettier-ignore
const rows: Row[] = [
  ['AAPL', 'Apple Inc.', 'XNAS', 'common_stock', '320193', '10-K', '2026-11-03', '0000320193-26-000026', 'Common Stock'],
  ['AMZN', 'Amazon.com, Inc.', 'XNAS', 'common_stock', '1018724', '10-K', '2026-02-06', '0001018724-26-000004', 'Common Stock'],
  ['ANT', 'Anthropic, PBC (Class A)', 'XNAS', 'common_stock', '2130357', '8-A12B', '2026-11-17', '0001628280-26-074342', 'Class A common stock'],
  ['BRK.B', 'Berkshire Hathaway Inc. (Class B)', 'XNYS', 'common_stock', '1067983', '10-K', '2026-03-02', '0001193125-26-083899', 'Class B Common Stock'],
  ['GOOGL', 'Alphabet Inc. (Class A)', 'XNAS', 'common_stock', '1652044', '10-K', '2026-02-05', '0001652044-26-000018', 'Class A Common Stock'],
  ['JNJ', 'Johnson & Johnson', 'XNYS', 'common_stock', '200406', '10-K', '2026-02-11', '0000200406-26-000016', 'Common Stock'],
  ['JPM', 'JPMorgan Chase & Co.', 'XNYS', 'common_stock', '19617', '10-K', '2026-02-13', '0001628280-26-008131', 'Common stock'],
  ['KO', 'The Coca-Cola Company', 'XNYS', 'common_stock', '21344', '10-K', '2026-02-20', '0001628280-26-010047', 'Common Stock'],
  ['MELI', 'MercadoLibre, Inc.', 'XNAS', 'common_stock', '1099590', '10-K', '2026-02-25', '0001099590-26-000006', 'Common Stock'],
  ['META', 'Meta Platforms, Inc. (Class A)', 'XNAS', 'common_stock', '1326801', '10-K', '2026-01-29', '0001628280-26-003942', 'Class A Common Stock'],
  ['MSFT', 'Microsoft Corporation', 'XNAS', 'common_stock', '789019', '10-K', '2026-07-29', '0001193125-26-323660', 'Common stock'],
  ['NVDA', 'NVIDIA Corporation', 'XNAS', 'common_stock', '1045810', '10-K', '2026-02-25', '0001045810-26-000021', 'Common Stock'],
  ['TSLA', 'Tesla, Inc.', 'XNAS', 'common_stock', '1318605', '10-K', '2026-01-29', '0001628280-26-003952', 'Common stock'],
  ['V', 'Visa Inc. (Class A)', 'XNYS', 'common_stock', '1403161', '10-K', '2026-11-05', '0001403161-26-000134', 'Class A Common Stock'],
  ['WMT', 'Walmart Inc.', 'XNAS', 'common_stock', '104169', '10-K', '2026-03-13', '0000104169-26-000055', 'Common Stock'],
  ['XOM', 'Exxon Mobil Corporation', 'XNYS', 'common_stock', '34088', '10-K', '2026-02-18', '0000034088-26-000045', 'Common Stock'],
  // ADRs (20-F filers whose NYSE-traded class is American Depositary Shares or Receipts).
  ['BABA', 'Alibaba Group Holding Limited', 'XNYS', 'adr', '1577552', '20-F', '2026-05-20', '0001193125-26-231755', 'American Depositary Shares, each representing eight Ordinary Shares'],
  ['BP', 'BP p.l.c.', 'XNYS', 'adr', '313807', '20-F', '2026-03-06', '0000313807-26-000006', 'American Depositary Shares'],
  ['HSBC', 'HSBC Holdings plc', 'XNYS', 'adr', '1089113', '20-F', '2026-02-26', '0001089113-26-000010', 'American Depositary Shares, each representing 5 Ordinary Shares'],
  ['INFY', 'Infosys Limited', 'XNYS', 'adr', '1067491', '20-F', '2026-06-15', '0001193125-26-270520', 'American Depositary Shares, each represented by one Equity Share'],
  ['NVO', 'Novo Nordisk A/S', 'XNYS', 'adr', '353278', '20-F', '2026-02-04', '0000353278-26-000012', 'American Depositary Receipts, each representing one B Share'],
  ['NVS', 'Novartis AG', 'XNYS', 'adr', '1114448', '20-F', '2026-02-04', '0001114448-26-000004', 'American Depositary Shares, each representing 1 share'],
  ['SAP', 'SAP SE', 'XNYS', 'adr', '1000184', '20-F', '2026-02-26', '0001104659-26-020058', 'American Depositary Shares, each representing one Ordinary Share'],
  ['SHEL', 'Shell plc', 'XNYS', 'adr', '1306965', '20-F', '2026-03-12', '0001628280-26-017024', 'American Depositary Shares, each representing two ordinary shares'],
  ['SONY', 'Sony Group Corporation', 'XNYS', 'adr', '313838', '20-F', '2026-06-18', '0001193125-26-274893', 'American Depositary Shares'],
  ['TM', 'Toyota Motor Corporation', 'XNYS', 'adr', '1094517', '20-F', '2026-06-10', '0001193125-26-264811', 'American Depositary Shares'],
  ['TSM', 'Taiwan Semiconductor Manufacturing Company Limited', 'XNYS', 'adr', '1046179', '20-F', '2026-04-16', '0001628280-26-025362', 'Common Shares, listed only in connection with American Depositary Shares'],
  ['UL', 'Unilever PLC', 'XNYS', 'adr', '217410', '20-F', '2026-03-12', '0000217410-26-000007', 'American Depositary Shares, each representing one ordinary share'],
];

function toEntry([symbol, name, exchange, type, cik, form, filedOn, accession, title]: Row) {
  const listing = listingSchema.parse({
    id: `${exchange}:${symbol}`,
    symbol,
    name,
    exchange,
    exchangeName: exchangeNames[exchange],
    instrumentType: type,
    quoteCurrency: 'USD',
    calendar: { id: usEquityCalendar.id, version: usEquityCalendar.version },
    evidence: {
      source: 'sec_edgar',
      cik,
      form,
      filedOn,
      securityTitle: title,
      url: `https://www.sec.gov/Archives/edgar/data/${cik}/${accession.replaceAll('-', '')}/${accession}-index.htm`,
    },
  } satisfies Listing);
  // Tiingo writes share classes with a hyphen (BRK-B) and lower-case tickers.
  return { listing, tiingoTicker: symbol.replace('.', '-').toLowerCase() };
}

// Venue and tracked index come from the issuer. Dates are Tiingo's first observations.
const funds: CatalogueEntry[] = [
  [
    'SPY',
    'ARCX',
    'State Street SPDR S&P 500 ETF Trust',
    'S&P 500',
    '1993-01-29',
    'https://www.ssga.com/us/en/intermediary/etfs/state-street-spdr-sp-500-etf-trust-spy',
  ],
  [
    'ONEQ',
    'XNAS',
    'Fidelity Nasdaq Composite Index ETF',
    'Nasdaq Composite',
    '2003-10-01',
    'https://www.fidelity.com/bin-public/060_www_fidelity_com/documents/mutual-funds/etf-name-changes.pdf',
  ],
  [
    'QQQ',
    'XNAS',
    'Invesco QQQ ETF',
    'Nasdaq-100',
    '1999-03-10',
    'https://www.invesco.com/us/en/financial-products/etfs/invesco-qqq-trust-series-1.html',
  ],
].map(([symbol, exchange, name, index, availableFrom, url]) => ({
  listing: listingSchema.parse({
    id: exchange + ':' + symbol,
    symbol,
    name,
    exchange,
    exchangeName: exchangeNames[exchange as ExchangeMic],
    instrumentType: 'benchmark_etf',
    quoteCurrency: 'USD',
    calendar: { id: usEquityCalendar.id, version: usEquityCalendar.version },
    evidence: { source: 'fund_issuer', url, index, availableFrom },
  }),
  tiingoTicker: symbol.toLowerCase(),
}));

/** The verified catalogue, sorted by symbol and validated at startup. */
export const catalogue: readonly CatalogueEntry[] = rows
  .map(toEntry)
  .concat(funds)
  .sort((a, b) => a.listing.symbol.localeCompare(b.listing.symbol));

const byId = new Map(catalogue.map((entry) => [entry.listing.id, entry]));

export function findListing(id: string): CatalogueEntry | undefined {
  return byId.get(id);
}

export const searchPageSize = 20;

/**
 * Searches by ticker or issuer name. Exact ticker matches rank first, then
 * ticker prefixes, then name matches; ties keep symbol order.
 */
export function searchListings(query: { q?: string; exchange?: ExchangeMic; offset: number }) {
  const q = query.q?.trim().toUpperCase() ?? '';
  const ranked: { entry: CatalogueEntry; rank: number }[] = [];
  for (const entry of catalogue) {
    const { listing } = entry;
    if (query.exchange && listing.exchange !== query.exchange) continue;
    let rank: number | undefined;
    if (!q) rank = 0;
    else if (q === 'BENCHMARK' && listing.instrumentType === 'benchmark_etf') rank = 1;
    else if (listing.symbol === q) rank = 0;
    else if (listing.symbol.startsWith(q)) rank = 1;
    else if (
      listing.name.toUpperCase().includes(q) ||
      (listing.evidence.source === 'fund_issuer' &&
        listing.evidence.index.toUpperCase().includes(q))
    )
      rank = 2;
    if (rank !== undefined) ranked.push({ entry, rank });
  }
  ranked.sort((a, b) => a.rank - b.rank);
  const page = ranked.slice(query.offset, query.offset + searchPageSize);
  const next = query.offset + searchPageSize;
  return {
    listings: page.map((r) => r.entry.listing),
    nextCursor: next < ranked.length ? String(next) : null,
  };
}
