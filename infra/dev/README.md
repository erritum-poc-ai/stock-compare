# Stock Compare Azure dev pilot

Live in `australiaeast`, in `rg-stock-compare-dev-aue`.

- **Web:** the only public entry point, behind Microsoft sign-in (assigned users). nginx passes `/v1/` to the API on the same origin.
- **API:** internal ingress only, 0 to 1 replicas. Reads `TIINGO_API_TOKEN` from Key Vault with its managed identity.
- **Not managed here:** resource group, pipeline identities and their roles, sign-in app, Key Vault role assignment and secret values, budget. See the [platform runbook](https://github.com/erritum-poc-ai/landing-zone-azure/blob/main/docs/stock-compare-dev-pilot.md).

## Change it

1. Merge to `main`. HCP workspace `stock-compare-dev` plans automatically; auto-apply is off.
2. For code changes, run **Publish GHCR images (manual)**, then set `api_image` / `web_image` in HCP to the printed digests and queue a new plan.
3. Read the plan, then approve it.

| HCP variable | Value |
| --- | --- |
| `TFC_AZURE_PROVIDER_AUTH` (env) | `true` |
| `TFC_AZURE_PLAN_CLIENT_ID`, `TFC_AZURE_APPLY_CLIENT_ID` (env, sensitive) | Pipeline identities |
| `tenant_id`, `subscription_id`, `log_analytics_workspace_id`, `auth_client_id` (sensitive) | Set privately |
| `api_image`, `web_image` | `ghcr.io/erritum-poc-ai/stock-compare-*@sha256:<digest>` |

## Offline checks

```sh
terraform -chdir=infra/dev fmt -check -recursive
terraform -chdir=infra/dev init -backend=false -input=false -lockfile=readonly
terraform -chdir=infra/dev validate
terraform -chdir=infra/dev test
```

## Known gaps

Outbound traffic is not restricted to the data providers, and the Tiingo request budget is counted in memory, so a restart resets it. Accepted for owner-only use. The [data-licensing limits](../../README.md#data-licensing) still apply: do not give others access.
