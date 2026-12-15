# Contributing to Stock Compare

This project follows Google-inspired engineering practices: design docs before features, small reviewable changes, and checks that run the same locally and in CI. It is not an official Google project and does not claim full compliance with any Google style guide.

## Before you write feature code

1. Read every file in [`docs/design/`](./docs/design/) and the [ADRs](./docs/adr/).
2. Check [open questions](./docs/design/open-questions.md) for blockers that affect your change (especially Q1, data rights).
3. If your change alters an accepted decision, add a superseding ADR and a new decision-log row. Do not rewrite accepted records.

## Setup

Requirements: Node 26.14 (see `.nvmrc`) and pnpm 12.29 (`packageManager` in `package.json`).

```sh
pnpm install --frozen-lockfile
pnpm dev:api        # API on http://127.0.0.1:3000
pnpm web            # Expo web
pnpm android        # Requires Android SDK and JDK 17+
pnpm ios            # Requires macOS and Xcode
```

### API environment

The API reads its configuration from environment variables at startup and refuses to start if any is invalid. Without a Tiingo token, search works and comparisons return `503 provider_not_configured`.

| Variable | Default | Purpose |
|---|---|---|
| `TIINGO_API_TOKEN_FILE` | unset | Path to a file holding the Tiingo token. Preferred over `TIINGO_API_TOKEN` because it keeps the token out of shell history. |
| `TIINGO_API_TOKEN` | unset | The Tiingo token itself. Set only one of the two. |
| `TIINGO_HOURLY_BUDGET` / `TIINGO_DAILY_BUDGET` | `45` / `950` | Upstream request budget (D21, D26). Capped at the Starter quota of 50 and 1,000. |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:8081` | Comma-separated origins allowed to call the API from a browser (the Expo web dev server by default). |
| `HOST` / `PORT` | `127.0.0.1` / `3000` | Listen address. Binding to anything but loopback is a deliberate opt-in. |

## Checks

Run all of these before pushing. CI runs the same commands.

| Command | Purpose |
|---|---|
| `pnpm format:check` | Prettier (Markdown is excluded; review prose by hand) |
| `pnpm lint` | Oxlint with type-aware rules (oxlint-tsgolint), including `no-floating-promises` and `no-misused-promises` |
| `pnpm typecheck` | `tsc --noEmit` for the API, core and client |
| `pnpm test` | Vitest |
| `pnpm test:stress` | Offline integration, fault, quota and load checks against provider stubs ([details](./docs/testing/integration-stress.md)) |
| `pnpm security:secrets` | Secretlint |
| `pnpm security:audit` | `pnpm audit --audit-level high` |
| `pnpm build` | API bundle plus web, Android and iOS JavaScript exports |

## Rules

- Strict TypeScript. Validate every external boundary (config, HTTP, provider data, URL state, storage) with Zod.
- Erasable TypeScript only (D32): no enums, namespaces or constructor parameter properties. Node runs the API's `.ts` files by stripping types, and `erasableSyntaxOnly` makes typecheck reject anything else.
- Financial calculations live in `packages/core`, are pure, and are tested against hand-computed values.
- Adapter tests use recorded or hand-written fixtures only. Never call a live provider in tests or CI.
- Secrets live in server environment variables only. Never use `EXPO_PUBLIC_` for credentials and never commit `.env` files or market data.
- Do not scrape websites for data or work around anti-bot controls.
- Report verification honestly: say which platforms you actually built and ran.

## Commits and reviews

- One logical change per commit, with a message that explains why.
- Pull requests need passing CI and a description of how the change was verified.
- GitHub Actions are pinned to full commit SHAs; update them deliberately.
