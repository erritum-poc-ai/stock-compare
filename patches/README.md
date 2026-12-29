# Android dependency patches

These exact-version pnpm patches target Expo SDK 58, React Native 0.88.2 and Fabric. They affect local Android builds as well as CI. The Expo config plugin regenerates the Android defaults, manifest and source-build settings on each prebuild. CI supplies its own Gradle, Android Gradle Plugin and Kotlin versions.

## Compatibility boundaries

- Expo Core uses one ArrayBuffer implementation for Kotlin, JavaScript and JNI. The old Kotlin name remains a deprecated source alias. The old JVM class and native registration no longer exist. Preserve the Kotlin and C++ type IDs when updating converters.
- Expo FileSystem must be built from source because the published SDK 58 AAR links to the retired class. Build any future binary consumers from compatible sources too. CI checks DEX references, the FileSystem provider, SoLoader and the bundled Expo configuration.
- Expo registers its proxy, readiness notifier and bridge through BaseReactPackage. Additional nested React packages must provide named module lookup. The three Expo modules share one registry per React application context.
- Screens dispatches pointer events for form sheets and uses a lifecycle-bound toolbar menu. On API 28, descendants retain their original cutout insets. API 29 uses the builder to clear a fully consumed cutout. Newer releases use typed insets. Safe Area Context relies on Fabric state.
- Reanimated forwards legacy event producers into timestamped dispatch. SVG tracks the drawing transform independently of hit testing and uses a software Gaussian blur for bitmap filters. DOM WebView serves bundled Android assets from a local HTTPS origin and disables direct file access.

## Verification

Use the CI workflow's manual Android emulator option for API 28 or 35. The disposable test checkout builds an x86-64 release with a probe above the comparison screen. It verifies a sliced typed array, an asynchronous ArrayBuffer, a text write, an SVG PNG export and the rendered comparison screen. API 28 also enables a simulated display cutout. This test build is never published. The normal pull request build uses ARM64 and the unmodified app entry point.

Review the whole Android job with Gradle warnings and Java lint enabled. Check hardware gestures, toolbar navigation, cutout placement and chart appearance separately. PNG export verifies rendering completes but does not compare pixels.

## Upgrades

Check upstream sources and remove resolved hunks and obsolete entries from `patchedDependencies`. Regenerate the lockfile with the pinned pnpm version, verify a clean frozen install and rerun both emulator profiles. Both container builds need the patch directory during installation. Keep pnpm store names short enough that Android Prefab does not parse a patch hash as an option.

### Upgrade checklist

1. Run `pnpm install --frozen-lockfile` from a clean checkout and `node scripts/ci/android-patches.ts`. The Android job checks the installed client graph against the workspace patch map and both container recipes before prebuild. Never widen a patch selector to make an upgrade pass.
2. Run `pnpm test` and `(cd apps/client && pnpm exec expo prebuild --platform android --no-install)`. Tests read the installed Expo template. For a changed template, compare the generated files to the new upstream defaults. Prefer deleting a transform when upstream provides the desired behavior. Otherwise update its input and output checks and add a failing fixture first.
3. For each changed dependency, compare the old patch with the new sources. Remove the old file and workspace entry. For outstanding changes use `pnpm patch <package>@<new-version>`, port only the remaining hunks and run `pnpm patch-commit <edit-directory>`. Review the resulting selector, diff and lockfile. Repeat the clean checks. Keep Core and FileSystem compatible as a pair.
4. Change CI tool pins together when required. The Gradle init script checks the selected classpaths and included plugin Java targets during configuration. Review the Android PR job (ARM64), package assertions and both container jobs. For toolchain, SDK or native patch upgrades also dispatch **CI** twice on the branch with **android_smoke** set to **28** and **35**. Review the Android job even if a different job fails. These manual x86-64 probes supplement the release build.

See the [review of the Gradle 9.9.4 upgrade](../docs/testing/android-upgrade-review.md) for the failures behind these checks.

## iOS header and initializer fixes

The SVG and Gesture Handler patches also define header-only conversion helpers as static inline functions so each translation unit can use them without emitting unused local definitions. The Gesture Handler and Safe Area Context aggregate initializers follow the generated event field order and React Native RectangleEdges layout. When updating either library, compare the native initializers against its codegen specs and check the Release simulator build log. No diagnostic flags are changed.

Expo filesystem session delegates declare nullable errors and optional progress callbacks. The directory interface follows FileSystemManager's Swift String and URL contracts. Reanimated keeps its weak surface presenter nullable. Gesture tracking now snapshots only the touches collected, and SVG text uses owned glyph buffers and reads the first index of the next nonempty run. Verify download progress, touch cancellation and mixed-font text on iOS before rollout.
