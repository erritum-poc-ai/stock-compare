# Reviewing iOS dependency changes

> Historical record. Android and iOS builds have been retired.

Run the frozen install and both native jobs after changing a package patch. Review the full Release simulator log, including CocoaPods installation, the nested ExpoModulesJSI build, Swift and Clang diagnostics, the linker and Hermes. Compiler excerpts can repeat a diagnostic. A green check alone cannot establish a clean log.

## Framework headers

React Native 0.88.2 installs Debug, then replaces its framework for Release. After pod installation, run `node ../../../../scripts/ci/ios-headers.ts` from `apps/client/ios/Pods` once against a fresh project. It uses React Native's configuration selector before adjusting the simulator module map. Explicit textual imports keep C++ and forwarding headers usable outside the Objective-C umbrella. CocoaPods also installs prebuilt Expo headers independently of the pnpm sources.

Recheck the version, slice, module map and callback signatures against each new archive. Retire fixes as upstream adopts them. The script should fail if expected inputs change. Device archives and other build configurations need separate verification.

## Runtime checks

- Compare SVG paths, nested groups, inherited text, opacity and gradients before and after recycling a view. The SVG node dispatches to the concrete converter once before completing the React Native view update. Calling every parent converter would cast generated props to unrelated types.
- Check long-press activation, early release, swipe direction, navigation pop and keyboard movement. Exercise redirects, interrupted downloads, empty user activities and reloading the Expo runtime.
- Compile the iOS Metro bundle with the locked Hermes compiler and `-O -Werror -include-globals=apps/client/hermes-globals.def` from the repository root. The declarations describe runtime bindings and do not install polyfills. A strict-mode reference to an unknown identifier must still fail. Smoke-test a split bundle and web-only resize and image measurement.
- On a cold Linux run, confirm only Verify and bundle saves the setup-node pnpm store. The native toolchain caches have separate owners.
