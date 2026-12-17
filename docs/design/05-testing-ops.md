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

1. **Verify and bundle:** frozen install, `format:check`, `lint` (type-aware), `typecheck`, `test`, Secretlint, `pnpm audit --audit-level high`, then `pnpm build` (API bundle plus web, Android and iOS JavaScript exports).
2. **Android APK:** `expo prebuild` and Gradle `assembleRelease` on Ubuntu. Signed with the generated development keystore, so it is a test artifact, not a store build.
3. **iOS simulator build:** `expo prebuild`, CocoaPods and `xcodebuild` on a macOS runner with code signing disabled. It proves the iOS project compiles; it is not a device or App Store build.

The verify job also runs `expo install --check` so dependency updates cannot drift from the Expo SDK.

**Build-time controls (issue #5):**

- **Documentation fast path.** A `Classify changes` job compares the exact PR merge commit checked out by CI against its verified base parent. It preserves filenames verbatim and includes both paths of renames. `scripts/ci/native-build-scope.ts` marks the PR documentation-only when every path is a Markdown file at the repository root or under `docs/`, or the root `LICENSE`. The Android and iOS jobs are then skipped, which GitHub treats as passing the required checks under the same names. Any other path, an empty diff, an unexpected checkout, a failed classification, and every non-PR event run the full native builds.
- **Superseded runs.** A newer push to the same PR cancels the older run. `main`, merge-queue and scheduled runs are never cancelled.
- **Runner capacity.** Free `macos-26` (arm64) runners are sometimes short of capacity: the iOS job can wait 5–15 minutes, and GitHub may cancel it before it starts ("not acquired by Runner"). `ci-rerun-unacquired.yml` then reruns the run's failed and cancelled jobs, at most twice per run (D35). It runs from `main` on `workflow_run`, uses only the Actions API, and ignores jobs that started and runs that a newer push superseded.
- **Caches.** Android uses Gradle dependency caching (`setup-gradle`, open-source `basic` provider) and ccache for CMake, with the sloppiness settings ccache needs to cache precompiled-header compilations. iOS uses ccache plus React Native prebuilt tarballs and CocoaPods downloads. React Native's `USE_CCACHE` wrapper recorded no compilations in CI, so `xcodebuild` instead receives `CC`/`CXX` wrappers that hard-code the ccache binary, the compiler, and a config file with React Native's ccache settings. Caches hold compiler objects and downloads, never build outputs. They are written only by pushes to `main`; PRs read them. Each native job prints `ccache --show-stats --verbose` and uploads its ccache log (command lines and results, 7-day retention) so cache misses can be diagnosed.
- **Not adopted:** single-architecture PR builds, which need an owner decision because they narrow PR coverage, and Debug builds or schedule-only native checks.

`codeql.yml` runs JavaScript/TypeScript and Actions analysis. (It would be skipped on a private fork unless the repository variable `ENABLE_CODEQL` is `true`.)

**Automatic patching:** Dependabot (`.github/dependabot.yml`) opens grouped weekly updates for pnpm packages and Actions after a 3-day cooldown. `dependabot-auto-merge.yml` queues patch, minor and digest-only (SHA) bumps for squash merge (D22). Every semver-major update, in any ecosystem, stays open for owner review; Dependabot still proposes it, as a separate PR 14 days after release. It runs on `workflow_run` after CI succeeds because GitHub blocks `pull_request_target` in public repositories by default. The trigger is limited to `dependabot/**` branches, so other CI runs don't leave skipped runs behind. It never checks out PR code, and it requires one verified Dependabot commit. The `main` ruleset holds the merge until CI and CodeQL pass. React, React Native and Expo SDK majors are excluded: `dependabot.yml` does not propose them, and the auto-merge workflow refuses them if they appear; `expo-upgrade-check.yml` runs daily and opens a checklist issue when any newer stable `expo` release ships, major, minor or patch (D30, D34).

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
