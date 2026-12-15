# ADR 0002: Market-data provider strategy

**Status:** Proposed (2026-12-15); public release blocked on open question Q1.

## Context

Market data must sit behind swappable adapters with one production adapter (Tiingo) and one clearly-marked dev-only adapter. A terms review on 2026-12-15 found:

- Tiingo EOD offers split- and dividend-adjusted closes (CRSP method) for US venues and the Shanghai and Shenzhen exchanges.
- Tiingo self-serve plans are internal use only (ToS §7.3). Starter and trial plans may not persist data or derived products (§1.6(a)). Derived products may be shared only if they cannot be used to reconstruct the data (§1.6(c)).
- Tiingo's search endpoint is beta and not recommended for production.
- A candidate unofficial web source (Stooq) now serves a browser-verification challenge; automating around it would be circumvention.

## Decision

1. Define a `MarketDataProvider` interface (listing metadata and adjusted daily observations) in a server-only module. Clients never talk to providers.
2. **Production adapter:** Tiingo EOD (`/tiingo/daily/{ticker}` and `/prices`), token from the `TIINGO_API_TOKEN` environment variable, startup fails if missing. Listings come from a verified catalogue, not beta search.
3. **Dev-only adapter:** a local CSV adapter reading developer-supplied files, labelled "Unofficial development data: may have gaps, not for investment decisions". It is refused unless the API binds to loopback and `DATA_PROFILE=development`. It never acts as a fallback for Tiingo.
4. A rights profile (`starter`, `paid-internal`, `licensed-redistribution`) controls storage and outputs. `starter` keeps data in memory only for the request; persistence requires a paid profile.

## Consequences

- MVP coverage is US and Chinese listings only; broader coverage needs a second licensed provider (Q2).
- Until Q1 is resolved, the app is for the key holder's own use.
- On Starter, every view refetches, so the 50 requests/hour limit is tight.

## Alternatives

| Option | Advantages | Disadvantages |
|---|---|---|
| Yahoo/Stooq web endpoints in dev | Global coverage | Unofficial, terms risk, anti-bot challenges |
| Paid global provider (e.g. EODHD, Twelve Data) | Broader exchanges | Cost and separate licence review |
| Client-side calls with user key | No server | Key on device; inconsistent limits |
