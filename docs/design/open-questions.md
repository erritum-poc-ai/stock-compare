# Stock Compare: decisions and open questions

| Field | Value |
|---|---|
| Document | Decision log and open questions |
| Parent | [Master design](./00-design-doc.md) |
| Status | Draft for review |
| Revision | 1.0 |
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
| D15 | 2026-12-15 | Dependabot weekly updates for npm/pnpm and GitHub Actions, with a 3-day release cooldown. Patch and minor updates auto-merge after all required checks pass; majors need review. React/React Native and Expo SDK majors are excluded and tracked by a monthly upgrade-check issue. | Owner request for automatic patching. CI's `expo install --check` blocks updates that break Expo SDK alignment. | Accepted | Owner |

## Open questions

| ID | Question | Why it matters | Proposed default / next step | Owner | Blocking? |
|---|---|---|---|---|---|
| Q1 | Which Tiingo plan and written rights cover display to other people, storage, CSV export and derived series? | Tiingo ToS §§1.6 and 7.3: self-serve data is internal-use only; Starter forbids persistent storage. | Run privately for the key holder only. Request a redistribution quote and written terms before any shared deployment. | Owner/Legal | **Yes**, for any non-personal use |
| Q2 | Which exchanges beyond Tiingo's US and Chinese coverage are needed? | "Any major exchange" is not met by Tiingo alone. | Ship US + China listings that pass verification; evaluate a second licensed provider behind the same interface. | Product/Data | Yes, for a broad-coverage claim |
| Q3 | Where do authoritative exchange holiday calendars come from? | Needed to tell closed sessions from missing data. | Use a licensed or official calendar per exchange; until then, label gaps "no observation" without claiming holidays. | Data | Yes, for slice 2 gap labels |
| Q4 | Hosting, budget, alert channel and on-call? | Deployment, monitoring and CD. | Private use first; choose a host before any shared beta. | Owner | Yes, before deployment |
| Q5 | Chart renderer and image export? | Accessibility, performance and export reliability on all platforms. | Prototype `react-native-svg` in slice 3; image export only if reliable. | Engineering | No |
| Q6 | Is SEO a hard requirement? | Would justify a Next.js web client. | No for MVP. | Product | No |
| Q7 | Code licence for the repository? | Required before making the repository public. | Resolved by D14: MIT. | Owner | Resolved |
| Q8 | Is GitHub Code Security available for private CodeQL? | CodeQL on private repos needs it. | Resolved by D14: the public repo runs CodeQL at no cost. | Owner | Resolved |
