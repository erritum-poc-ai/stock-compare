# ADR 0009 — Support the web client and API

Accepted by the owner on 2026-12-29.

The owner retired the Android and iOS applications. Keep Expo Router and React Native Web for the browser client. Preserve the shared calculation library, API, accessible touch controls and browser support on small screens.

This supersedes the mobile targets in [ADR 0001](0001-framework.md) and retires the build selection described in [ADR 0006](0006-skip-native-builds-on-web-only-main.md). Mobile build policies and platform patches recorded in earlier decisions no longer apply.

CI builds the web client and API, tests both containers when their inputs change and keeps the existing quality and security checks. Remove only the Android APK and iOS simulator build requirements. A future native release would need a new decision and fresh device validation.
