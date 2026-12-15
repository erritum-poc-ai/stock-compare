# Stock Compare: data design

**Status:** Draft for review; release rights unverified. **Owner:** Data. **Reviewers:** Licensing/legal, engineering, product. **Audience:** adapter authors and release reviewers.

## Problem, goals, and non-goals

Prices from different markets and vendors are not directly comparable. Preserve source lineage, make the currency basis and data gaps explicit, and use verified adjusted daily closes. Do not scrape provider sites, silently invent values, substitute an unofficial provider in production, or claim universal coverage.

## Requirements

| ID | Data requirement |
|---|---|
| F1 | Stable listing identity and verified metadata: exchange MIC, local ticker, provider mapping, quote unit/currency, time zone, versioned session calendar and availability. |
| F2–F4 | Exchange-local civil dates, adjusted prices, holiday/closure classification, strict FX alignment, common anchors and explicit incompatibility states. |
| F5–F7 | Show source and coverage notes; rights-aware exports; deterministic ingest keys and complete provenance. |

**Non-functional targets, not claims:** reconcile representative observations and corporate actions for each covered venue; every applied load has a successful checksum and action/run record; failed loads must leave still-entitled last-good intact.

## Sources and build-time terms review (2026-12-15)

| Source | Evidence checked | Consequences / open rights |
|---|---|---|
| Tiingo EOD | [Docs](https://www.tiingo.com/documentation/end-of-day): server-token REST for metadata and `adjClose` incorporating splits and dividends; ticker ZIP includes reserved symbols. [Search docs](https://www.tiingo.com/documentation/utilities/search) explicitly discourage production use of beta search. [EOD product](https://www.tiingo.com/products/end-of-day-stock-price-data) advertises U.S. coverage but does not verify individual stocks or ADRs. | Check account-specific access for each listing’s exact symbol, exchange, USD quote, and available dates before including it in the catalogue. Use documented endpoints/datasets only. |
| Tiingo self-serve access | [Pricing](https://www.tiingo.com/about/pricing): Starter 50 requests/hour, 1,000/day, 500 unique symbols/month, 1 GB/month; individual Power 10,000/hour, 100,000/day, 40 GB/month. EOD product page lists internal commercial 20,000/hour, 150,000/day, 100 GB/month. | Advertised figures, not verified account quotas. Confirm entitlements, horizon and multipart quota accounting in writing; use lower configured limits and a request reserve. The owner uses Starter (D20); the API enforces its own request budget (D21). Authenticated coverage checks are recorded below. |
| Tiingo terms | [Terms of Use](https://www.tiingo.com/tos), last updated 2026-12-03 at review: §§1.6 and 7.3. Starter/trials prohibit durable storage of data and derived products and require transient removal. Eligible paid plans permit storage only within terms and require purging on downgrade/expiry unless separately agreed. §7.3 limits API data to internal consumption unless authorized. §1.6(c) conditions derived products on non-substitution and non-reconstructability. | Neither adjusted closes nor dense normalized observations are assumed redistributable. A price anchor plus daily normalized values can reconstruct a history. Get explicit written rights for the app use, caching and retention (including fixtures/backups), public display/API delivery, exports and any other intended distribution. A display licence is not CSV or image permission. For permitted redistribution use “Data sourced by Tiingo” linked to Tiingo unless another approved form applies. |
| ECB reference FX | [ECB reference rates](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html), [EXR data API](https://data-api.ecb.europa.eu/service/data/EXR/D.USD.EUR.SP00.A?format=csvdata&startPeriod=2026-12-10), [copyright](https://www.ecb.europa.eu/services/disclaimer/html/index.en.html). The sample USD/EUR GET returned HTTP 200 with daily dates and observations. Rates are indicative; ordinarily published around 16:00 CET on TARGET business days. | Confirm rights and coverage for exact series and currencies, cite ECB and label converted observations as modified. Reference rates are not executable quotations or synchronized market closes. |
| Development CSV | Local, developer-supplied records with permission and a source manifest; unofficial, potentially incomplete, never for investment decisions. | Loopback-only, explicit opt-in, not a public import endpoint, not a fallback. Do not circumvent anti-bot controls or source terms; no generated market data in a demo. |

Recheck official terms and product/account schedules **at each release candidate build**. Record URLs, review date, reviewer, agreement version, allowed markets and permitted outputs in a rights record. Keep agreements and account details out of git. Release stays blocked until Data/Legal signs off. Default plotted CSV excludes raw prices, adjusted prices and underlying FX rates; even derived rows require written clearance. If CSV cannot be licensed, choose a provider/scope adjustment with Product, not a silent missing feature.

## Data model and ingest flow

```mermaid
flowchart LR
  Inputs[Verified catalogue, EOD, and ECB FX] --> Stage[Validate canonical rows and source coverage]
  Stage -->|validated| Store[(Atomic upsert with provenance)]
  Stage -->|rejected| Event[Redacted failure event]
  Store --> View[Common-window analysis and rights check]
```

Under the `starter` rights profile (D20) there is no store for Tiingo data: validated rows go straight to the analysis for the current request and are then discarded. The `equity_observation` and `load` records below apply only under a profile that permits persistence. A `load`-style audit record without data values may still be kept.

- `listing`: stable app ID, exchange MIC, display symbol and issuer name, verified instrument type (common stock or ADR) and evidence reference, provider aliases with validity windows, USD quote currency, timezone, session calendar and its version, verified first/last available dates. Do not merge listings by ticker text or stitch histories across symbol reuse without evidence. Exclude unmapped or reserved symbols. Use official/licensed venue calendars with verified historical dates; no weekdays-only calendar pretending to be authoritative.
- `equity_observation` key `(provider, listingId, sessionDate)`; positive finite adjusted close in normalized currency units, schema/adjustment basis and provenance reference. Corporate actions are included once; do not re-apply dividends/splits. Use one consistent source vintage for a series; adjusted-history revisions can require refetching an entire eligible history. Never mix overlapping vintages with incompatible adjustment bases.
- `fx_observation` key `(provider, currency, referenceDate)`; positive finite units per EUR, quote metadata and provenance reference. Missing, not published, unsupported, and invalid are distinct. Exchange dates are local session labels, not JS local-zone timestamps; normalize vendor EOD stamps using documented provider semantics.
- `load`: source, dataset key, canonical non-secret request parameters, request/run ID, UTC retrieval time, validated row count, SHA-256 of canonical sorted rows plus schema version, success/failure/unchanged status. Failed/no-body loads record unavailable checksum and zero accepted rows rather than a fabricated checksum. Transactions reject inconsistent duplicates, sort deterministically, and only publish a validated complete replacement for the requested scope. Unchanged content is idempotent; track retrieval attempts separately. Prune status/metadata and data per the rights record.

## Coverage, calculations, and alternatives

Require an official or licensed listing source to verify the instrument type and U.S. listing venue. Match that record to the provider symbol and USD price history; an ambiguous match or unverified instrument stays out of the catalogue. Do not infer ADR status from a ticker suffix or substitute the underlying foreign shares. Reconcile sample splits and dividends, plus depositary ratio changes for ADRs, against source records before relying on adjusted-close returns. Document the provider’s treatment of ADR fees and withholding; do not represent the results as net investor returns.

First Tiingo coverage candidates are NVIDIA ([NVDA, Nasdaq common stock](https://www.sec.gov/Archives/edgar/data/1045810/000104581026000003/nvda-20260120.htm)) and Anthropic ([ANT, Nasdaq Class A common stock](https://www.nasdaq.com/market-activity/stocks/ant)), plus TSM as a representative ADR candidate. For ANT, verify the earliest available observation and distinguish pre-listing dates from missing records; do not extend its history backwards.

### Tiingo Starter verification (2026-12-15)

Authenticated, read-only checks against the owner’s Starter account using the documented `/tiingo/daily/{ticker}` and `/prices` endpoints, about ten requests in total. Responses were kept in memory and discarded. This record lists dates and events only, not Tiingo prices.

| Ticker | Tiingo name and exchange | First / last date returned | Corporate actions checked |
|---|---|---|---|
| NVDA | NVIDIA Corp, `NASDAQ` | 1999-01-22 / 2026-12-14 | The 10-for-1 split appears on 2024-06-10 (`splitFactor` 10), and `adjClose` is continuous across it. A cash dividend appears on 2026-12-02, and earlier `adjClose` values reflect it. |
| ANT | Anthropic PBC - Class A, `NASDAQ` | 2026-11-19 / 2026-12-14 | None yet. The first observation matches the listing date, with no pre-listing rows. |
| TSM | Taiwan Semiconductor Manufacturing, `NYSE` | 1997-10-09 / 2026-12-14 | A cash dividend appears on 2026-12-10, and earlier `adjClose` values reflect it. |

Findings that constrain the catalogue:

- **Instrument type is not available from Tiingo.** Beta search reports TSM as `assetType: Stock`, the same as NVDA. ADR status must come from an official or licensed listing source, as already required above. ETFs are labelled (`SPY` is `ETF`), which helps reject them, but that label is not used as verification.
- **Tickers are not unique.** Search returns a Canadian `ANT` (a different issuer) and a Canadian `NVDA` listing alongside the U.S. ones. The catalogue must pin each listing to its exchange and provider identity and confirm the match from the metadata endpoint, never from ticker text alone.
- **No usage headers.** Responses carried no rate-limit or remaining-quota headers, so the API must count its own upstream requests (D21).
- **Not yet checked:** ADR depositary-ratio changes, delistings, symbol reuse, and Tiingo FX. FX still comes from the ECB ([ADR 0003](../adr/0003-currency-conversion.md)).

| Approach | Advantages | Disadvantages | Decision |
|---|---|---|---|
| Verified Tiingo catalogue + documented EOD + ECB | Adjusted pricing, auditable FX, provider isolation | Limits, rights, calendar metadata and exchange gaps | Proposed with release gate |
| Provider beta search or inferred venue from ticker suffix | Quicker discovery | Reserved symbols, unstable response and wrong currency/calendar | Reject |
| Fill missing equity days or fall back to raw prices | Always draws a line | Fabricates performance or changes meaning | Reject |

See ADRs [0002: provider](../adr/0002-data-providers.md), [0003: currency](../adr/0003-currency-conversion.md), [0004: calculations](../adr/0004-calculation-methodology.md), and [0005: common dates](../adr/0005-common-period.md). Publish a coverage matrix with catalogue counts, venue/currency, time ranges, unsupported exchanges, delayed/revised EOD and FX gaps. Do not treat public marketing symbol counts as verified coverage.

### Market-data provider review (2026-12-15)

**Recommendation:** Keep Tiingo Starter for the owner-only MVP. Trial EODHD Historian first if Tiingo's historical coverage, corporate-action handling, or quotas become limiting. Do not switch just to address the reported timeout, and do not silently mix price series from different vendors. This review does not change the provider, retention rules, or public-release gate ([Q1 and Q9](./open-questions.md)).

The reported failure was reproducible with AAPL, TSLA and NVDA from 1990-01-01 to 2026-12-15 (`Max`, `Common overlap`, AUD). Tiingo returned prices; the ECB timed out on the combined USD/AUD history request, causing HTTP 503. Fetching FX history in bounded windows fixed the exact live comparison (HTTP 200; [issue #28](https://github.com/erritum-poc-ai/stock-compare/issues/28), [PR #29](https://github.com/erritum-poc-ai/stock-compare/pull/29)). Changing the stock-price vendor would not have fixed this.

| Provider | Fit for Stock Compare | Limitations |
|---|---|---|
| [Tiingo Starter](https://www.tiingo.com/about/pricing) | Free for individual internal use. Its [EOD adjusted close](https://www.tiingo.com/documentation/end-of-day) includes splits and dividends. Representative listings were checked above. | 50 requests/hour and 1,000/day before the app reserve. Older history and most corporate actions across the catalogue have not been independently reconciled. |
| [EODHD Historian](https://eodhd.com/pricing) | First paid candidate: US$19.99/month, 30+ years advertised on major exchanges, higher request limits, and [split- and dividend-adjusted daily close](https://eodhd.com/help/methodology). | History varies by ticker; U.S. listing and ADR mappings need verification. The free tier advertises one year, so it cannot validate deep history. Personal access does not grant public display rights. |
| [Massive (formerly Polygon)](https://massive.com/stocks) | Better fit for intraday bars, trades and quotes, or for using separate corporate-action records. | [Aggregate bars adjust for splits, not dividends](https://massive.com/knowledge-base/article/is-massives-stock-data-adjusted-for-splits-or-dividends). They are not a drop-in input for total return: we would have to apply and verify dividend adjustments ourselves. History depth varies by plan. |
| [Sharadar Prices](https://sharadar.com/prices) | Relevant for delistings, ticker changes and backtesting. Its [adjusted close](https://sharadar.com/docs/stocks) accounts for splits, dividends and spinoffs. | Full history is advertised from December 1997, so it cannot cover the earliest years of the `Max` range. |

These are vendor-published capabilities and prices, not independently measured reliability or verified coverage. An indexed excerpt from the [Tiingo vs. Polygon discussion](https://www.reddit.com/r/algotrading/comments/1ka6yv8/tiingo_vs_polygon_as_data_source/) raised concerns about pre-2010 Tiingo data. The full thread was not accessible during this review; the excerpt is a reason to test, not a vendor ranking.

**Trial before switching:** Compare AAPL before 2010, NVDA across its June 2024 split, and TSM across ADR dividend dates. Verify the listing and quote currency, compare missing sessions and request latency, and reconcile adjusted-return changes against issuer or depositary records rather than comparing raw adjusted price levels. Keep the evaluation in memory under the current Tiingo terms. Switch only if the trial shows materially better coverage or fewer unexplained discrepancies, or if the current quota becomes a real constraint. Confirm public display and redistribution rights separately before any public release; an individual API subscription is not enough.

## Security, reliability, and rollout

Keep auth headers and market payloads out of logs. No checkout snapshots of Tiingo data; use redacted recorded responses only where permitted, and isolate restricted fixtures from public CI. For schema regression tests when records cannot lawfully be captured, use hand-written protocol cases explicitly labelled as tests, not demo data. Use bounded refresh concurrency, backoff and account quotas; incident handling retains still-licensed last-good snapshots and alerts on stale or rejected loads. Review date/calendar fixtures, splits/dividends, duplicate keys, range holes, FX direction, and schema changes before any market-data demo. See the [release gates](./05-testing-ops.md) and [open questions](./open-questions.md) for ownership and unresolved coverage.
