# What took 26 commits in the Gradle 9.9.4 upgrade?

> Historical record. Android and iOS builds have been retired.

[PR #96](https://github.com/erritum-poc-ai/stock-compare/pull/96/commits) combined a Gradle upgrade, an AGP migration, a warning cleanup across native packages, and new runtime tests. Of 25 CI runs on the branch, 12 Android jobs failed, 11 passed and two were cancelled. A cancelled workflow can still contain a completed Android job. The first passing Android job was already at commit 7. The remaining work included changing the release criteria and exercising previously untested paths.

| Commits in order | Evidence and cause | Earliest useful check |
| --- | --- | --- |
| 1–5 · 2708f13, 1ce7251, d4ec19b, 3e2ce35, 6236ee1 | The wrapper is generated. Moving the override into prebuild exposed [an invalid Expo export](https://github.com/erritum-poc-ai/stock-compare/actions/runs/52270746353/job/161647109012), then [an undefined default import](https://github.com/erritum-poc-ai/stock-compare/actions/runs/52271161250/job/161648540406). Web export also loads the plugin. | Typecheck, run Expo prebuild and check the web image inputs. CI now selects Gradle directly. |
| 6–8 · 5dcbe79, 0d9960f, 017a5e9 | [Gradle's Kotlin metadata](https://github.com/erritum-poc-ai/stock-compare/actions/runs/52271580489/job/161650109255) exceeded the Expo compiler's supported version. [Overriding requests individually](https://github.com/erritum-poc-ai/stock-compare/actions/runs/52272500526/job/161652871818) conflicted with React Native's shared plugin classpath. The catalog fix [passed](https://github.com/erritum-poc-ai/stock-compare/actions/runs/52273129085/job/161654929268). The next change aligned the app, cache and metaspace settings. | Configure the composite build with the CI init script. Check selected Kotlin versions. Keep a cold release build for memory pressure. |
| 9–12 · 1a109ac, 970b3d2, 93ab529, 0f33151 | Enabling AGP 9 defaults exposed removed [libraryVariants](https://github.com/erritum-poc-ai/stock-compare/actions/runs/52278785930/job/161673745532) and [ndkDirectory](https://github.com/erritum-poc-ai/stock-compare/actions/runs/52279944138/job/161677804042) APIs in sequence. [Manifest merging](https://github.com/erritum-poc-ai/stock-compare/actions/runs/52280800732/job/161680517625) then exposed conflicting SoLoader values. | Exercise configuration, then `:app:processReleaseMainManifest` and packaged Expo config. |
| 13–15 · 1f2cc1c, c6186f7, 0b84421 | More native patches changed pnpm paths. [Prefab treated patch_hash= as an option](https://github.com/erritum-poc-ai/stock-compare/actions/runs/52285507501/job/161696055548). Shortening the store paths restored the build. Extra diagnostics located remaining deprecations. | Inspect installed paths immediately after install. Collect warnings in the first build. |
| 16–18 · 21f154e, 46d3ff7, fe5fab0 | [AGP 9.5.3 required newer Java](https://github.com/erritum-poc-ai/stock-compare/actions/runs/52295039323/job/161728059066) on the plugin compile classpath. Raising React Native's target [broke Expo's Java 11 consumer](https://github.com/erritum-poc-ai/stock-compare/actions/runs/52295848797/job/161730499505). Selecting AGP on the app classpath kept the plugin API compatible. | Check the app classpath separately from plugin targets. |
| 19–22 · 51257c6, 1d078b2, 5e360c4, 77ea90d | SVG, WebView, FileSystem and JNI changes expanded runtime scope. The [startup probe timed out](https://github.com/erritum-poc-ai/stock-compare/actions/runs/52301187837/job/161748459443). A later [Screens compile failure](https://github.com/erritum-poc-ai/stock-compare/actions/runs/52305279198/job/161762179733) returned Unit instead of WindowInsetsCompat. The next Android job passed on API 35. | Compile changed native modules and run binary I/O probes. A timeout alone cannot identify its cause. |
| 23–26 · 31625e0, 6958265, 784f914, 9394d08 | Added API 28 cutout and SVG coverage, fixed formatting, restored ARM64 as default, and normalized checkout across Git versions. | Format locally, run both emulator profiles and retain the [normal release check](https://github.com/erritum-poc-ai/stock-compare/actions/runs/52314974394/job/161823195356). |

For the next upgrade, establish the smallest passing Gradle and Kotlin change first. Review AGP defaults separately. Split unrelated warning migrations by native module with their runtime checks. The [upgrade checklist](../../patches/README.md#upgrade-checklist) describes the automated and manual gates.

## Why the Android rebuild was faster

The full Android job on `main` fell from **22m 12s to 6m 03s** after the upgraded toolchain had built once. Both runs built all four Android ABIs and processed 585 Gradle tasks. The ARM64-only pull request build covers less work, so it is excluded from this comparison.

| Measure | [First main build after #96](https://github.com/erritum-poc-ai/stock-compare/actions/runs/52327110502/job/161836590305) | [Next main build after #100](https://github.com/erritum-poc-ai/stock-compare/actions/runs/52372375467/job/161991925058) |
| --- | ---: | ---: |
| First job step to completion, excluding queue time | 22m 12s | 6m 03s |
| Gradle build | 19m 57s | 3m 17s |
| C++ compiler cache hits | 0 of 1,540 | 1,540 of 1,540 |
| Gradle tasks restored from cache | 67 of 585 | 208 of 585 |
| Gradle tasks executed | 518 | 377 |

**Why the old caches helped less.** GitHub Actions can restore an archive using a fallback key. Inside that archive, ccache checks compiler inputs for each compilation and Gradle checks inputs for each cacheable task. The first build restored archives from before the toolchain and native dependency changes. Gradle could reuse 67 task outputs, but every cacheable C++ call missed. Downloading the archives alone could not avoid recompilation.

**What changed.** In #96 we added Gradle, Android Gradle Plugin and Kotlin versions to the Android cache keys alongside the Expo fingerprint, runner platform and JDK. This gave the upgraded build a fresh key while retaining fallback lookup. Only pushes to `main` save these caches on a primary key miss. Repeating a PR build could read the older archives but could not replace them with the newly compiled objects.

The first `main` build saved both archives under the new toolchain key. The next build had a different Expo fingerprint, but fallback lookup restored those archives and ccache reused every eligible compilation. Gradle saved 16m 40s, while time outside Gradle grew by 31s. The improvement came from reuse across compatible builds. The validation checks added in #100 do not make a cold compiler run faster.

**How to verify the next upgrade.** Compare two pushes to `main` with the same architecture coverage. Match the first job's `Cache saved with key` lines to the next job's `Cache restored from key` lines. Check ccache's `Hits` and `Misses`, Gradle's `actionable tasks` summary and the `BUILD SUCCESSFUL` duration. If compiler misses persist, inspect the uploaded ccache log within seven days for changes in compiler inputs.

## Where to look after compiler hits approach 100% (#103)

The [Android job after #100](https://github.com/erritum-poc-ai/stock-compare/actions/runs/52372375467/job/161991925058) spent 12 seconds installing ccache and another 5 seconds installing JS dependencies. CI now runs both in parallel, retries a failed package install with a fresh index and checks both exit codes. That job also spent 16 seconds saving ccache despite zero local writes. Android now skips that upload only when ccache reports zero writes after resetting its counters for the build. It still saves Gradle outputs independently. The next fingerprint can use the previous compiler archive via the fallback key.

The [iOS PR build](https://github.com/erritum-poc-ai/stock-compare/actions/runs/52370311057/job/161984714675) hit 529 of 531 cacheable calls. Expo still reported 53 seconds building ExpoModulesJSI in a separate Xcode invocation. CI now saves the simulator slice and its build hash after a successful build on main. Restore requires matching runner architecture, Xcode build and both lockfiles. Expo still checks its own sources, headers and toolchain and rebuilds on mismatch. CI omits editor indexing and separate dSYM bundles for unsigned simulator builds. It keeps Release compilation and the same simulator architectures.

To verify reuse, compare jobs of the same event type from their first step, excluding queue time. Check Android setup duration, ccache writes and whether the compiler upload ran. On iOS, compare the Xcode timing summary and look for `xcframework slices up to date, skipping build` after a matching main build has saved the framework. The framework build can overlap other tasks, so its full duration is not a prediction of elapsed time saved.
