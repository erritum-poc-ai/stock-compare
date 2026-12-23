# Azure landing-zone integration assessment

Assessment of `stock-compare`'s integration points and how they map to the `erritum-poc-ai` Azure landing zone (`australiaeast`).

**Status:** Planning note only. No Azure resources, credentials, or deployment workflows are provisioned by this document. See the platform pilot plan in [`landing-zone-azure/docs/stock-compare-dev-pilot.md`](https://github.com/erritum-poc-ai/landing-zone-azure/blob/main/docs/stock-compare-dev-pilot.md) and tracking issue [`landing-zone-azure#34`](https://github.com/erritum-poc-ai/landing-zone-azure/issues/34).

## Integration inventory

`stock-compare` currently has **no database, no email service, no auth provider, and no Cloudflare resources** (the earlier AWS landing-zone pilot was removed in PR #52).

| Integration | Current implementation | Port to Azure? | Target Azure mapping |
| --- | --- | --- | --- |
| **API (`apps/api`)** | Stateless Hono server on Node.js 26 (`@hono/node-server`, Zod) | **Yes (direct port)** | **Azure Container Apps** (consumption, `australiaeast`). Minimal or no code changes. |
| **Web client (`apps/client`)** | Expo static web export (`expo export --platform web`) | **Yes (direct port)** | Serve from **Azure Container Apps** in `australiaeast` (stays inside the `australiaeast` policy boundary with zero location exemptions). |
| **Tiingo EOD API** (`api.tiingo.com`) | Split/dividend-adjusted closing prices (`apps/api/src/tiingo.ts`) via `TIINGO_API_TOKEN` | **No (keep external)** | No Azure equivalent. Store `TIINGO_API_TOKEN` in **Azure Key Vault** (read via Managed Identity) and allow outbound HTTPS `api.tiingo.com:443`. |
| **ECB FX API** (`data-api.ecb.europa.eu`) | Public, unauthenticated daily euro reference rates CSV (`apps/api/src/ecb.ts`) | **No (keep external)** | No Azure equivalent. Allow outbound HTTPS `data-api.ecb.europa.eu:443`. |
| **iOS / Android clients** | Expo native builds | **No (keep on Expo / GitHub Actions)** | Mobile builds remain outside Azure and call the Azure HTTPS API URL. |
| **Runtime config** (`apps/api/src/config.ts`) | `HOST`, `PORT`, `CORS_ALLOWED_ORIGINS`, `TIINGO_HOURLY_BUDGET`, `TIINGO_DAILY_BUDGET`, `TIINGO_API_TOKEN` / `TIINGO_API_TOKEN_FILE` | **Yes (maps 1:1)** | Container Apps environment variables plus a Key Vault secret reference for `TIINGO_API_TOKEN`. |

## Operational constraints to preserve on Azure

1. **Keep `maxReplicas = 1`:** `RequestBudget` (`apps/api/src/budget.ts`) stores rolling hourly/daily Tiingo request counts in process memory (`TIINGO_HOURLY_BUDGET=45`, `TIINGO_DAILY_BUDGET=950` vs. Tiingo Starter's 50/hr and 1,000/day limits). Scaling past 1 replica multiplies the budget per instance and can exceed provider limits.
2. **Restarts and scale-to-zero reset the in-memory budget:** The quota reserve is not a guard against repeated resets or overlapping revisions. `minReplicas = 1` avoids idle scale-down, not restarts or rollout overlap. Start with no live provider token; establish a quota control that covers these cases before enabling live Tiingo calls.
3. **No persistence on Tiingo Starter:** Tiingo Starter ToS prohibits persisting market data or derived products (see [ADR 0002](adr/0002-data-providers.md)). Do not add a database or persistent cache for Tiingo responses unless the data license is upgraded.
4. **Keyless execution & privacy:** When onboarding proceeds, use HCP Terraform native GitHub VCS integration with separate Entra ID OIDC `plan`/`apply` identities (`auto-apply: false`, zero HCP tokens in GitHub Actions secrets) and never commit tenant/subscription IDs or API tokens to this repository.
