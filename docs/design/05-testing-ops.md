# Stock Compare: testing and operations

**Status:** Draft for review. **Owner:** Engineering. **Reviewers:** QA, security, accessibility, data. **Audience:** contributors, reviewers, and operators.

## Goals and non-goals

Prove correctness with offline, repeatable tests and report platform coverage honestly. No live provider calls in CI. No claim that a platform works until it has been built and run there.

## Test strategy

| Layer | What | Tooling |
|---|---|---|
| Calculations | Index, total return, CAGR, volatility, drawdown, best/worst periods, FX conversion, common period. Hand-computed references; edge cases for missing data, single point, splits, currency mismatch, different calendars. | Vitest |
| Adapters | Parsing, validation, and error handling against recorded or hand-written fixtures (see licence limits in [data design](./03-data-design.md)). Never live calls. | Vitest |
| API | Schemas, limits, error codes, request IDs, rights enforcement, last-good preservation on refresh failure. | Vitest + `app.request` |
| Client | URL round-trip, table/chart parity, states; web E2E for the critical journey. | Vitest; Playwright when the first UI slice lands |
| Accessibility | Automated checks on web, plus manual keyboard, VoiceOver, TalkBack, and web screen-reader walkthroughs before release. | axe (web), manual |

## CI/CD (GitHub Actions)

`ci.yml` runs on every push and pull request:

1. **Verify and bundle:** frozen install, `format:check`, `lint` (type-aware), `typecheck`, `test`, Secretlint, `pnpm audit --audit-level high`, then `pnpm build` (API bundle plus web JavaScript export).

The verify job also runs `expo install --check` so dependency updates cannot drift from the Expo SDK.

**Build-time controls (issue #5):**

- **Superseded runs.** A newer push to the same PR cancels the older run. `main`, merge-queue and scheduled runs are never cancelled.

`codeql.yml` runs JavaScript/TypeScript and Actions analysis. (It would be skipped on a private fork unless the repository variable `ENABLE_CODEQL` is `true`.)

**Dependency review** supersedes D22. Dependabot opens updates but cannot queue a merge. The owner must review dependency and lockfile changes, scripts, action pins and image inputs at the exact PR head before merging. Review publisher provenance and required checks before release.

**Comparison requests** require JSON and the X-Stock-Compare header set to 1. Browser origins must appear in the configured allowlist. The web proxy removes the Origin header only for browser-confirmed same-origin requests. Originless automation is trusted on loopback or the private API network with the same required header. The header prevents simple cross-site requests and is not an authentication secret.


**Delivery (the CD part):** pushes to the default branch publish the web/API bundles, the development APK, and the simulator app as workflow artifacts kept for 14 days. There is no automatic deployment to a public host. Deployment is blocked on Q1 (data rights) and Q4 (hosting) in [open questions](./open-questions.md); add a deploy job with a protected environment and approval once both are resolved.

Action references are pinned to full commit SHAs; update them deliberately.

## Observability

- Structured JSON logs with a server-generated request ID, status, and duration; no tokens, IPs, query strings or market data.
- When ingestion lands: per-dataset freshness (last success, last attempt, row count, checksum), refresh failure counters, and an alert when a refresh fails or data passes its staleness threshold. The alert channel is decided with hosting (Q4).
- Failed refreshes never replace last-good data.

## Platform verification log

| Date | Platform | Evidence | Result |
|---|---|---|---|
| 2026-12-15 | Web, Android, iOS JS bundles | `pnpm build` on Windows | Exported all three bundles |
| 2026-12-15 | API runtime | Built `dist/server.mjs` started on loopback; `GET /healthz` → 200, unknown path → typed 404, invalid `PORT` fails at startup | Passed |
| 2026-12-15 | Android native | Local Gradle `assembleRelease` on Windows (JBR 25, SDK 37, NDK 27.1) | **Failed** in the `react-native-worklets` CMake step (`ninja: manifest 'build.ninja' still dirty`) with object paths at the 250-character Windows limit. Environment issue, not app code; the Linux CI job is the Android native evidence. Fix locally with a shorter checkout path or long-path support. |
| 2026-12-15 | iOS native | Not buildable on Windows; first evidence will come from the GitHub macOS job | Unverified locally |

No app has yet been launched on an emulator, simulator, or device.

## Release gates

The first, personal-use version requires verified common-stock and ADR coverage, confirmed Tiingo plan rights (Q1), and source reconciliation before using real data. Exercise common-stock and ADR comparisons, including USD and converted views, and verify that ETFs, OTC securities and non-U.S. listings are rejected, including by direct ID or link. When a recently listed stock has limited history, show the applied comparison window and do not fill pre-listing dates. When persistence is not permitted, test that raw and derived data are not retained. A later shared or public deployment also requires written redistribution rights, an approved host and alerting (Q4), accessibility walkthroughs, and a privacy note.
