# Stock Compare Azure dev pilot

This root defines the **health-first Azure Container Apps** deployment for `dev` based on the [landing-zone scaffolder](https://github.com/erritum-poc-ai/landing-zone-azure/blob/main/docs/self-service-onboarding.md) and [accepted pilot plan](https://github.com/erritum-poc-ai/landing-zone-azure/blob/main/docs/stock-compare-dev-pilot.md). It targets a pre-provisioned `rg-stock-compare-dev-aue` resource group in `australiaeast` with the seven ADR-0006 tags, GHCR digest-pinned images, HTTPS-only ingress, `minReplicas = 0` / `maxReplicas = 1`, and **no `TIINGO_API_TOKEN`**. It does not create the resource group, Entra identities, HCP workspace, budget, registry, or custom DNS. Issue [#54](https://github.com/erritum-poc-ai/stock-compare/issues/54) tracks the migration, not approval to apply it.

## Offline checks

From the repository root (Terraform 1.17.3 as in landing-zone CI):

```sh
terraform -chdir=infra/dev fmt -check -recursive
terraform -chdir=infra/dev init -backend=false -input=false -lockfile=readonly
terraform -chdir=infra/dev validate
terraform -chdir=infra/dev test
```

Initialization may download the locked provider. Tests use synthetic IDs and a mocked provider; they do not prove Azure access, policy, cost, or HCP federation. The registry's membership checker should reject the real `planned` entry until the platform approves it. Do not advance the registry just to pass that check.

## Bootstrap gates for the platform owner

1. **Review and record before changing anything live.** Verify the private binding for the existing `lz-pilot` non-production subscription, the effective policies in `australiaeast`, cost headroom and the proposed rollback. Pre-record the authorized scope in the private operations journal. Keep the public registry and docs free of live IDs, budget values/recipients, raw plans, state and secrets.
2. **Establish the boundary.** After separate approval, the platform owns the creation and lifecycle of `rg-stock-compare-dev-aue`, the two Entra identities and the `stock-compare-dev` workspace. Verify required resource provider registrations and effective access to `log-lz-pilot-aue` (see [permission regressions](https://github.com/erritum-poc-ai/landing-zone-azure/blob/main/docs/permission-regressions.md)). The starter disables provider auto-registration; neither workload identity should gain subscription-wide write or standing role-administration access to work around a missing permission.
3. **Configure native HCP VCS only after approval.** Bind `erritum-poc-ai/stock-compare`, protected `main`, and working directory `infra/dev` to `stock-compare-dev`. Use remote execution and state, enroll in `state-backup`, and disable auto-apply and automatic speculative PR plans. The workspace configures the backend; this root intentionally has no CLI `cloud` binding. Do not run a real local plan or apply. Restrict who can queue runs, edit variables, approve applies and read state. The owner must approve each exact saved plan from a reviewed `main` commit. No HCP tokens, Azure secrets, or GitHub artifact-deploy identity in app CI.

### Configure federation privately

Use separate single-tenant apps and service principals: plan is read-only; apply has only the actions needed for the reviewed resources in the dedicated resource group. Treat linked-resource or subscription-scoped permissions as separate reviews. Use issuer `https://app.terraform.io`, audience `api://AzureADTokenExchange`, and these exact subject patterns (substitute the approved HCP org and project):

```text
organization:<HCP_ORG>:project:<HCP_PROJECT>:workspace:stock-compare-dev:run_phase:plan
organization:<HCP_ORG>:project:<HCP_PROJECT>:workspace:stock-compare-dev:run_phase:apply
```

| HCP variable category | Name | Value |
| --- | --- | --- |
| Environment | `TFC_AZURE_PROVIDER_AUTH` | `true` |
| Environment | `TFC_AZURE_PLAN_CLIENT_ID` | Plan application client ID |
| Environment | `TFC_AZURE_APPLY_CLIENT_ID` | Apply application client ID |
| Terraform (sensitive) | `tenant_id` | Approved Entra tenant ID |
| Terraform (sensitive) | `subscription_id` | Approved Azure subscription ID |
| Terraform (sensitive) | `log_analytics_workspace_id` | ARM resource ID of `log-lz-pilot-aue` |
| Terraform | `api_image` | `ghcr.io/erritum-poc-ai/stock-compare-api@sha256:<digest>` |
| Terraform | `web_image` | `ghcr.io/erritum-poc-ai/stock-compare-web@sha256:<digest>` |
| Terraform (sensitive) | `api_allowed_cidr` | Owner's public IPv4 as `/32`; the only source allowed to reach the API |
| Terraform | `cors_allowed_origins` | Exact web origin (defaults to `http://localhost:8081`) |

Do not configure a shared run client or a client secret. Scope these variables to this workspace, not an organization-wide variable set. UUID input validation does not verify that the IDs belong to the approved subscription or tenant.

## Current state

The API reads `TIINGO_API_TOKEN` from Key Vault through its managed identity and accepts traffic only from `api_allowed_cidr`. If the owner's address changes, update that variable and apply an approved plan. The notes below record the gates used for the first rollout; quota enforcement across restarts, egress restriction and Entra sign-in are still open.

## Next review: workload and smoke tests

- **Health-first deployment.** Review the API container ([`apps/api/Dockerfile`](../../apps/api/Dockerfile)), the Expo web container ([`apps/client/Dockerfile`](../../apps/client/Dockerfile)), immutable image sources, and Terraform resources in a follow-up. Target HTTPS-only Azure Container Apps Consumption in `australiaeast`, using the default Azure hostname(s), no custom DNS, and API `minReplicas = 0`, `maxReplicas = 1`. Agree on viewer access before enabling ingress; HTTPS alone is not access control. For separate origins, build the web bundle with its approved `EXPO_PUBLIC_API_URL` and set the API's `CORS_ALLOWED_ORIGINS` to the exact web origin (CORS is not authentication).
- **Leave `TIINGO_API_TOKEN` unset for the first hosted smoke.** Check the web export loads, `/healthz` succeeds, `/v1/status` reports the price provider unconfigured, listing search works, and a valid comparison returns `503 provider_not_configured`. Do not deploy the local stress fixture. For a later synthetic demo, use a reviewed, clearly labelled entrypoint with no access to live market providers.
- **Live data is a separate gate.** Before any token is added, verify owner-only access and data rights, and quota enforcement across restarts and overlapping revisions. Plan Tiingo and ECB egress for only their approved HTTPS endpoints and verify enforcement, accounting for necessary Azure platform traffic. Fixed adapter URLs are not an egress policy. Store the token directly in RBAC Key Vault, reference it via managed identity scoped to the secret, and keep its value out of Terraform state, images and logs. Do not persist Tiingo data or derived products on Starter.
- **Verify before promoting.** Check central diagnostics without tokens, headers or market data in logs, `cost-centre = cc-stock-compare` budget coverage (50/80/100% actual and 100% forecast; alert-only), and backup enrollment. Review and record evidence privately before requesting any registry-stage update. Roll back through a separately approved saved plan; do not delete the shared subscription, Log Analytics workspace, or unrelated resources.
