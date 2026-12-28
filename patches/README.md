# Android dependency patches

Expo SDK 58 generates opt-outs for the Android Gradle Plugin 9 DSL and built-in Kotlin. The client config plugin removes those opt-outs during prebuild. The pinned pnpm patches adapt the Android dependencies to those defaults, migrate Expo Constants to Android Components, and replace deprecated Gradle, Kotlin and React Native calls where supported.

When upgrading Expo, React Native or a patched library, check the upstream sources and remove resolved hunks and obsolete entries from `patchedDependencies`. Regenerate the lockfile with the pinned pnpm version and verify a frozen install. Both container builds need these files at install time.

Run a clean Android prebuild and release build with full Gradle warnings. Review the complete log, including manifest merging and compiler output. CI checks the packaged Expo config and SoLoader setting. On a device, also check cold startup, screen navigation, gestures and fetching binary responses. Preserve the public and JNI interfaces used by precompiled Expo modules.
