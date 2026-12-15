# Stock Compare: master design

| Field | Value |
|---|---|
| Title | Stock Compare |
| Authors | AI drafting assistant; product owner to confirm |
| Created | 2026-12-15 |
| Status | Draft for review |
| Revision | 1.1 |
| Reviewers | Product owner, engineering, data/licensing, accessibility and security (to assign) |
| Applies to | Web, Android, iOS, and the market-data API |

This is a Google-inspired design doc, not an official Google or company document. It does not imply affiliation with Google, any exchange, or a data provider. **Owner:** Product. **Audience:** reviewers and contributors deciding what to build and how to verify it.

## Problem, goals, and non-goals

Trading histories differ in length and in how corporate actions are reflected. The MVP compares verified USD-quoted common stocks and American Depositary Receipts (ADRs) listed on U.S. exchanges. Eligibility depends on the listing, not the issuer’s home country. Exclude ETFs, OTC securities and all non-U.S. listings. Ship only listings with verified identity, data and rights. The first data-backed version is for the owner’s personal use, not a shared or public deployment.

This is an analysis tool. It does not place trades, recommend investments, forecast prices, track portfolios, require accounts, or provide an official benchmark. Intraday, complete exchange coverage, and SEO are not MVP promises.

## Requirements

| ID | MVP requirement |
|---|---|
| F1 | Search verified U.S. exchange-listed common stocks and ADRs by ticker/name and exchange. Show exchange, quote currency, calendar, and coverage limits. |
| F2 | Compare 1–10 eligible listings on a single-axis, base-100 total-return chart. Derive common start from data; distinguish closed sessions, missing data, and dates outside coverage. Offer a labelled common-overlap option. |
| F3 | Report total return, CAGR, annualized volatility, max drawdown, and best/worst daily periods. Explain measurement window, assumptions, and incompatibilities. |
| F4 | Offer USD returns by default and conversion to a supported base currency with an explicit FX convention and no hidden interpolation. |
| F5 | Provide a text summary and equivalent observation table on all platforms. Export the plotted rows with provenance to rights-cleared CSV. Add image export only if reliability and rights are verified. |
| F6 | Share a versioned URL containing series, range, and options, not personal data, prices, or credentials. |
| F7 | Display loading, empty, stale, partial, and failure states, with attribution and an analysis-only notice. |
| F8 | Run the same core journey on web, Android, and iOS. |

### Non-functional targets, not claims

- **Correctness:** hand-computed reference tests and a documented source reconciliation before release.
- **Accessibility:** WCAG 2.2 AA target on the critical path; verify keyboard, screen readers, contrast, focus, 48dp/48 CSS px controls, and reduced motion.
- **Performance:** initial target p95 under 500 ms for warm search and under 2 seconds for a cached 10-series, one-year chart response and first render, measured on the documented beta baseline. Measure cold fetch separately.
- **Reliability and security:** preserve entitled last-good data on refresh failure; signal staleness and missing coverage. No live provider access in unit tests, no secrets in bundles, and no third-party analytics in MVP.

## Architecture and alternatives

```mermaid
flowchart LR
  User --> Expo[Expo client: iOS / Android / web]
  Expo --> API[Single TypeScript HTTP API]
  API --> Provider[Provider adapters: equity and FX]
  API --> Store[(Entitled last-good snapshots)]
  Core[Shared schemas and analysis types] --- API
  Core --- Expo
  Expo --> Outputs[Chart, text, table, export]
```

| Option | Advantages | Disadvantages | Decision |
|---|---|---|---|
| Expo + one API | One UI and domain, shared native/web routes, server-side credentials | Requires platform testing; web semantics need care | Proposed MVP |
| Next.js plus Expo | Stronger SEO and web-specific UX | Two UIs and build paths | If SEO becomes a hard requirement |
| Static data bundle / direct client calls | Little infrastructure | Licensing, stale bundles, key exposure and no shared quotas | Reject |
| Separate services and data lake | Independent scaling and ingest history | Operational overhead with no MVP need | Defer |

## Flows, security, and reliability

A verified catalogue answers search without hitting Tiingo per keystroke. The API resolves selected IDs, loads validated EOD and FX data under account-specific quotas, builds comparable observations, and checks rights before serialization. The client renders the same rows in chart, text/table and permitted exports. Share links resolve the same parameters against current entitled data, not a frozen snapshot. The API generates request IDs and redacts secrets and user inputs from logs. Licence terms govern access, caching, retention, display and export; missing rights fail closed. Do not scrape websites for production data.

## Testing, rollout, and risks

| Increment | Review/demo evidence |
|---|---|
| Scaffold (this change) | Expo review screen, API liveness, locked install, checks and compile workflows; no market-data feature |
| 1. Search | Verified listing catalogue, exchange/calendar metadata, offline adapter fixtures, visible limitations |
| 2. Series detail | Real entitled data, source reconciliation, refresh failure preserves last-good, coverage |
| 3. Chart | Index and metrics tests, text and equivalent table, accessibility walkthrough |
| 4. Compare | Common start/end, overlaps, FX, link round-trip including native |
| 5. Export | Rights checks, CSV parity and safety; image evaluation; release review |

Tiingo’s general U.S. EOD coverage does not establish coverage of specific stocks or ADRs. Verify the catalogue and exact plan before using live data. Until confirmed, use offline fixtures or permitted local development data; do not persist Tiingo raw or derived data by default. A public source repository does not grant permission to serve market data, and shared use is outside the first release. Other risks are calendar ambiguity, adjusted-price revisions, and native/web accessibility differences. See [decisions and open questions](./open-questions.md) for the approval and launch gates.

## Detailed designs

- [Product](./01-product-design.md)
- [Technical](./02-technical-design.md)
- [Data and licensing](./03-data-design.md)
- [HTTP API](./04-api-design.md)
- [Testing and operations](./05-testing-ops.md)
- [Architecture decisions](../adr/)

Structure references: [Software Engineering at Google, Documentation](https://abseil.io/resources/swe-book/html/ch10.html) and [Building Secure and Reliable Systems, Design Tradeoffs](https://google.github.io/building-secure-and-reliable-systems/raw/ch04.html).
