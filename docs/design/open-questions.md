# Stock Compare: decisions and open questions

| Field | Value |
|---|---|
| Document | Decision log and open questions |
| Parent | [Master design](./00-design-doc.md) |
| Status | Draft for review |
| Revision | 1.3 |
| Owner | Product owner (to confirm) |

Never rewrite an accepted decision; add a new row that supersedes it.

## Decision log

| ID | Date | Decision / assumption | Rationale | Status | Owner |
|---|---|---|---|---|---|
| D1 | 2026-12-15 | Analysis-only product: no trading, advice, price targets, or accounts. Analysis-only notice and attribution in the footer. | Scope and regulatory risk. | Proposed | Product |
| D2 | 2026-12-15 | Expo SDK 58 + Expo Router for iOS, Android and web from one codebase; one Node/Hono API. See [ADR 0001](../adr/0001-framework.md). | One UI and domain layer; keys stay server-side. | Proposed | Engineering |
| D3 | 2026-12-15 | Tiingo EOD adjusted closes as the only production equity adapter; a local developer-CSV adapter as the dev-only adapter. See [ADR 0002](../adr/0002-data-providers.md). | Required default; adjusted prices include splits and dividends. | Proposed; blocked for public release by Q1 | Data |
| D4 | 2026-12-15 | ECB euro reference rates for FX; cross rates through EUR; prior-fix carry of at most 4 calendar days, flagged. See [ADR 0003](../adr/0003-currency-conversion.md). | Official, documented, free reuse with citation. | Proposed | Data |
| D5 | 2026-12-15 | Base-100 total-return index from adjusted closes; ACT/365.25 CAGR; sample volatility of daily log returns annualized by observed frequency. See [ADR 0004](../adr/0004-calculation-methodology.md). | Readable, standard, and calendar-aware. | Proposed | Data |
| D6 | 2026-12-15 | Common start = latest first-available date; common-overlap mode keeps only shared dates. See [ADR 0005](../adr/0005-common-period.md). | Like-for-like comparison without hardcoded dates. | Proposed | Data/Product |
| D7 | 2026-12-15 | No Material Design 3 for MVP; neutral accessible components with platform conventions. | Avoids an extra UI dependency; M3 can be added later via an ADR. | Proposed | Design |
| D8 | 2026-12-15 | TypeScript 6.0.3, not 7.0. | typescript-eslint 8.76 supports TypeScript below 6.1, and type-aware `no-floating-promises` is required. | Accepted for scaffold | Engineering |
| D9 | 2026-12-15 | pnpm 12.28.0, Node 26.14. | Versions installed and verified on the development machine. | Accepted for scaffold | Engineering |
| D10 | 2026-12-15 | Scoped override `@expo/fingerprint@0.22.0>minimatch` → 11.0.12. | Fixes two moderate advisories in a build-time dependency; remove when Expo ships a fix. | Accepted for scaffold | Engineering |
| D11 | 2026-12-15 | GitHub private repository; Actions for verification and artifact delivery only; no public deployment. | Requested CI/CD; licence (Q1) and hosting (Q4) block public deployment. | Superseded by D14 | Owner |
| D12 | 2026-12-15 | Default branch `main`. | Matches sibling project and CI conventions. | Accepted | Engineering |
| D13 | 2026-12-15 | Keep pnpm's auto-added `minimumReleaseAgeExclude` entries for 14 recently released pinned packages (Hono, typescript-eslint, `@types/react`). | Required for the chosen versions; the exemption is listed explicitly rather than disabling the policy. Remove entries once the versions age past the threshold. | Accepted for scaffold; revisit | Engineering |
| D14 | 2026-12-15 | Public repository `erritum-poc-ai/stock-compare` under the MIT licence (resolves Q7, Q8). Actions still verify and deliver artifacts only; no public deployment of the app. `main` is protected by a ruleset requiring CI and CodeQL checks; admins may bypass. | Owner request. The repo contains no data, keys or account details, and public repos get CodeQL, secret scanning and macOS runners at no cost. A public repo is not a public app release, so Q1 and Q4 still block deployment. | Accepted | Owner |
| D15 | 2026-12-15 | Dependabot weekly updates for npm/pnpm and GitHub Actions, with a 3-day release cooldown. Patch and minor updates auto-merge after all required checks pass; majors need review. React/React Native and Expo SDK majors are excluded and tracked by a monthly upgrade-check issue. | Owner request for automatic patching. CI's `expo install --check` blocks updates that break Expo SDK alignment. | Superseded by D18 | Owner |
| D16 | 2026-12-15 | MVP covers verified USD-quoted U.S. exchange-listed ADRs only. No ordinary shares, ETFs, OTC receipts or non-U.S. listings. Keep USD as the default and retain supported base-currency conversion. | Owner confirmed the narrower listing scope without dropping FX. | Superseded by D19 | Product |
| D17 | 2026-12-15 | The first data-backed version is owner-only. Tiingo plan is undecided: no live access until the plan and coverage are verified, and no durable Tiingo storage without explicit permission. | Owner confirmed personal use first. Prevents assuming retention or distribution rights. | Superseded by D20 | Owner |
| D18 | 2026-12-15 | Every verified Dependabot update auto-merges after all required checks pass, including majors and digest-only (SHA) bumps. The only exception is a major (or unclassified) update to React, React Native or the Expo SDK (`react`, `react-dom`, `react-native`, `react-native-web`, `@react-native/*`, `@types/react`, `expo`, `expo-*`, `@expo/*`), which stays manual and is tracked by the monthly upgrade-check issue. Weekly schedule and cooldowns from D15 are unchanged. | Owner request. Required CI checks (including both native builds and `expo install --check`) still gate every merge; only SDK-level upgrades need coordinated native review. | Superseded by D22 | Owner |
| D19 | 2026-12-15 | MVP covers verified USD-quoted common stocks and ADRs listed on U.S. exchanges, including NVDA and ANT as coverage candidates. ETFs, OTC securities and non-U.S. listings stay out. USD remains the default and supported base-currency conversion remains available. | Owner confirmed common stocks plus ADRs. This supersedes D16 only; owner-only use and provider rights gates are unchanged. | Accepted | Product |
| D20 | 2026-12-15 | The owner uses the Tiingo free **Starter** plan; the first data-backed version stays owner-only. The API runs under the `starter` rights profile ([ADR 0002](../adr/0002-data-providers.md)): Tiingo prices are fetched live for each request, held in memory only for that request, and then discarded. No database, cache, fixture, backup or export holds Tiingo data, and responses are sent with `Cache-Control: no-store`. | Owner confirmed the plan and accepted live-only prices. Tiingo ToS §1.6(a) prohibits durable storage on Starter. Supersedes D17. | Accepted | Owner |
| D21 | 2026-12-15 | Keep up to 10 listings per comparison. The API counts its own upstream Tiingo requests against configured hourly and daily budgets (default 50/hour and 1,000/day, less a reserve). Each response reports the remaining budget, the client shows it, and a comparison that would exceed it is refused with `429 provider_budget_exhausted` before any upstream request is made. | Owner choice. On Starter, a 10-listing comparison costs about 10 requests, so roughly five fit in an hour. Tiingo sent no rate-limit headers during verification, so the app cannot rely on the provider to report usage. Refusing up front avoids half-loaded comparisons. | Accepted | Owner |
| D22 | 2026-12-15 | Dependabot patch, minor and digest-only (SHA) updates auto-merge after all required checks pass. Every semver-major update, for any npm package or GitHub Action, stays open for owner review. Unclassified updates to React, React Native or the Expo SDK also stay manual, and SDK majors are still not proposed (monthly upgrade-check issue). Schedule and cooldowns are unchanged. | Owner wants to review every major version. Supersedes D18. | Accepted | Owner |

## Open questions

| ID | Question | Why it matters | Proposed default / next step | Owner | Blocking? |
|---|---|---|---|---|---|
| Q1 | Which Tiingo plan will the owner use, and what does it allow for access, storage and exports? | Tiingo ToS §§1.6 and 7.3: Starter and trials prohibit durable storage; self-serve is not a redistribution licence. | Partly resolved by D20: owner-only use of Starter with live, in-memory requests. Storage, exports and any shared use still need a different plan or written redistribution rights. | Owner/Data | Resolved for owner-only live use; yes for storage, export or shared use |
| Q2 | Which markets are in the MVP? | Listing venue is separate from the issuer’s home country. | Resolved by D19: U.S. exchange-listed common stocks and ADRs. | Product | Resolved |
| Q3 | Where do authoritative exchange holiday calendars come from? | Needed to tell closed sessions from missing data. | Use a licensed or official calendar per exchange; until then, label gaps "no observation" without claiming holidays. | Data | Yes, for slice 2 gap labels |
| Q4 | Hosting, budget, alert channel and on-call? | Deployment, monitoring and CD. | Private use first; choose a host before any shared beta. | Owner | Yes, before deployment |
| Q5 | Chart renderer and image export? | Accessibility, performance and export reliability on all platforms. | Prototype `react-native-svg` in slice 3; image export only if reliable. | Engineering | No |
| Q6 | Is SEO a hard requirement? | Would justify a Next.js web client. | No for MVP. | Product | No |
| Q7 | Code licence for the repository? | Required before making the repository public. | Resolved by D14: MIT. | Owner | Resolved |
| Q8 | Is GitHub Code Security available for private CodeQL? | CodeQL on private repos needs it. | Resolved by D14: the public repo runs CodeQL at no cost. | Owner | Resolved |
| Q9 | Which eligible stocks and ADRs are verified in the chosen Tiingo plan, and how does it handle their corporate actions? | Advertised U.S. coverage is not evidence of a specific listing, price history, or adjustment basis. | Partly answered: NVDA, ANT and TSM were verified on Starter with a sample split and dividends reconciled (see the [data design](./03-data-design.md)). Still open: an official or licensed source for ADR classification, because Tiingo labels TSM as a plain stock, and a review of each catalogue entry beyond these three. | Data | Yes for each catalogue entry; not for offline tests |
