# Stock Compare

Compare historical performance, total return and risk for U.S. exchange-listed common stocks and American Depositary Receipts (ADRs) on iOS, Android and web. Comparisons use USD by default and can be converted to a selected base currency.

**Status:** personal-use MVP. Search works without a market-data token; live comparisons need a configured Tiingo account. This app is for analysis only. It gives no investment advice and does not trade.

**User guide:** [Read the Markdown guide](./docs/user-guide.md) or [download the PDF](./docs/user-guide.pdf).

## Layout

| Path | Contents |
|---|---|
| `apps/client` | Expo SDK 58 + Expo Router app (iOS, Android, web) |
| `apps/api` | Node 26 + Hono API for status, listing search, and comparisons |
| `packages/core` | Shared Zod contracts and financial calculations |
| `docs/design` | Design docs and the decision log |
| `docs/adr` | Architecture decision records |

## Quick start

```sh
pnpm install --frozen-lockfile
pnpm dev:api  # keep running in the first terminal
pnpm web      # run in a second terminal
```

See the [user guide](./docs/user-guide.md) for Tiingo setup, mobile testing, and troubleshooting. See [CONTRIBUTING.md](./CONTRIBUTING.md) for checks and native builds and [the master design](./docs/design/00-design-doc.md) for scope.

## Azure landing zone

The [Azure landing-zone registry](https://github.com/erritum-poc-ai/landing-zone-azure/blob/main/registry/catalogue.md) lists `stock-compare` as a `dev` candidate in `australiaeast`. The [app marker](./.landing-zone.json) declares that candidate; it is not evidence of approved membership or a deployment. See the [integration assessment](./docs/azure-landing-zone-assessment.md), [offline Terraform starter and bootstrap gates](./infra/dev/README.md), and [pilot tracking issue](https://github.com/erritum-poc-ai/stock-compare/issues/54).

## Licence

Code: [MIT](./LICENSE). Market data is not covered by this licence and is never committed.

## Data licensing

The first version with real data is for the owner’s personal use, subject to verified provider coverage and plan permissions. Public or shared use is out of scope until written data rights are in place. See open question Q1 in [docs/design/open-questions.md](./docs/design/open-questions.md).
