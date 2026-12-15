# ADR 0002: Market-data provider strategy

**Status:** Proposed (2026-12-15); public release blocked on open question Q1. The listing scope referenced below was superseded by [D19](../design/open-questions.md): verify provider coverage for both common stocks and ADRs. The undecided-plan consequences below were superseded by [D20 and D21](../design/open-questions.md): the owner uses Starter with live, in-memory requests and an app-enforced request budget.

## Context

Market data must sit behind swappable adapters with one production adapter (Tiingo) and one clearly-marked dev-only adapter. A terms review on 2026-12-15 found:

- Tiingo EOD advertises split- and dividend-adjusted closes for U.S. venues; this does not establish coverage or treatment of individual ADRs.
- Tiingo self-serve plans are internal use only (ToS §7.3). Starter and trial plans may not persist data or derived products (§1.6(a)). Derived products may be shared only if they cannot be used to reconstruct the data (§1.6(c)).
- Tiingo's search endpoint is beta and not recommended for production.
- A candidate unofficial web source (Stooq) now serves a browser-verification challenge; automating around it would be circumvention.

## Decision

1. Define a `MarketDataProvider` interface (listing metadata and adjusted daily observations) in a server-only module. Clients never talk to providers.
2. **Production adapter:** Tiingo EOD (`/tiingo/daily/{ticker}` and `/prices`), token from the `TIINGO_API_TOKEN` environment variable, startup fails if missing. Listings come from a verified catalogue, not beta search.
3. **Dev-only adapter:** a local CSV adapter reading developer-supplied files, labelled "Unofficial development data: may have gaps, not for investment decisions". It is refused unless the API binds to loopback and `DATA_PROFILE=development`. It never acts as a fallback for Tiingo.
4. A rights profile (`starter`, `paid-internal`, `licensed-redistribution`) controls storage and outputs. `starter` keeps data in memory only for the request; persistence requires a paid profile.

## Consequences

- MVP coverage is verified USD-quoted ADRs on U.S. exchanges only (D16). The initial data-backed app is for the owner’s personal use only.
- The Tiingo plan is undecided. Confirm account permissions and representative ADR coverage before any live use (Q1, Q9); do not assume the account permits persistence.
- On Starter, every view refetches, so the 50 requests/hour limit is tight.

## Alternatives

See the [market-data provider review](../design/03-data-design.md#market-data-provider-review-2026-12-15) for the Tiingo, EODHD, Massive (Polygon), and Sharadar comparison and the proposed validation trial. The review recommends keeping Tiingo Starter for the owner-only MVP; it does not change this ADR's public-release gate.

| Option | Advantages | Disadvantages |
|---|---|---|
| Yahoo/Stooq web endpoints in dev | Global coverage | Unofficial, terms risk, anti-bot challenges |
| Paid global provider (e.g. EODHD, Twelve Data) | Broader exchanges | Cost and separate licence review |
| Client-side calls with user key | No server | Key on device; inconsistent limits |
