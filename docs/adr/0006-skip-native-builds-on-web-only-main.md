# ADR 0006: Skip native builds on web-only changes to `main`

> Historical record. Android and iOS builds have been retired.

**Status:** Proposed

**Date:** 2026-12-25

## Context

Pull requests already skip unaffected native builds using path checks and Expo native fingerprints (D28). Pushes to `main` still build the mobile apps even when only the web container or Azure deployment changes. For [PR #72's merge](https://github.com/erritum-poc-ai/stock-compare/actions/runs/51768174821), the Android job ran for 7 minutes 33 seconds and the iOS runner waited for 5 minutes 5 seconds before starting a 6-minute 51-second job. That merge did not change either mobile app.

## Decision

On a push to `main`, classify all paths changed from the previous branch tip to the new tip. Skip both native jobs only if every changed path is documentation or on the explicit web-deployment allowlist. Keep `Verify and bundle` and any applicable web container checks running. If the range or classification is unavailable or unexpected, run the native jobs.

Keep the existing pull-request fingerprint behavior. Shared app source, dependencies, native configuration, and build tooling still trigger both native jobs on `main`. Keep full native builds on merge-queue, scheduled, and manual runs. Android still builds all four architectures on `main` when the native job runs.

## Consequences

- Web-only and docs-only commits no longer get new mobile artifacts. Use the most recent successful `main` build containing the mobile changes. Manually dispatched CI can rebuild for verification; it does not publish new `main` artifacts under the existing publication policy.
- An unfamiliar file triggers both builds rather than risking an invalid skip. The allowlist deliberately excludes shared JavaScript and TypeScript, even if the Expo native fingerprint is unchanged.
- To revert the optimization, remove the push classification path. A skipped classifier already causes the workflow to run both native jobs.
