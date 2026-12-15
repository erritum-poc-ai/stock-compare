# Stock Compare

Compare historical stock performance, total return, risk and currency-adjusted results on iOS, Android and web.

**Status:** scaffold for design review. There is no market-data feature yet. This app is for analysis only. It gives no investment advice and does not trade.

## Layout

| Path | Contents |
|---|---|
| `apps/client` | Expo SDK 58 + Expo Router app (iOS, Android, web) |
| `apps/api` | Node 26 + Hono HTTP API (`GET /healthz` only) |
| `packages/core` | Shared Zod contracts and, later, pure financial logic |
| `docs/design` | Design docs and the decision log |
| `docs/adr` | Architecture decision records |

## Quick start

```sh
pnpm install --frozen-lockfile
pnpm dev:api
pnpm web
```

See [CONTRIBUTING.md](./CONTRIBUTING.md) for checks and native builds, and [the master design](./docs/design/00-design-doc.md) for scope.

## Licence

Code: [MIT](./LICENSE). Market data is not covered by this licence and is never committed.

## Data licensing

Public use is blocked until written data rights are in place. See open question Q1 in [docs/design/open-questions.md](./docs/design/open-questions.md).
