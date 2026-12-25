# Azure dev re-onboarding

This root describes two scale-to-zero Container Apps in `australiaeast`. By default both apps use HTTPS-only internal ingress and the environment blocks public network access. The web container proxies read-only status and catalogue requests to the API within the environment. This root creates no Key Vault or runtime identity and uses no Tiingo token. Merging this configuration does not deploy it.

## Prepare the first deploy

1. Review the target and update the [landing-zone registry](https://github.com/erritum-poc-ai/landing-zone-azure/blob/main/registry/repos.yaml) to `planned`. Confirm the dedicated group, inherited policies, central Log Analytics workspace, and workload budget. Record out-of-band platform changes before executing them.
2. Have the platform owner bootstrap the resource group and the `stock-compare-dev` workspace in the existing HCP Terraform Azure project. Verify the previous workspace and group are retired before reusing their names. Scope the GitHub VCS connection to `infra/dev` and trusted `main` commits. Keep auto-apply and automatic speculative PR plans off. Use distinct Entra OIDC plan and apply identities with least-privilege roles. Verify the plan identity can refresh Container Apps and resolve the log destination. Grant the apply identity linked workspace permissions only for the first environment build or an approved rebuild; remove the temporary grants after use. Follow the [landing-zone execution ADR](https://github.com/erritum-poc-ai/landing-zone-azure/blob/main/docs/adr/0001-hcp-terraform-and-oidc-execution.md).
3. Run **Publish GHCR images (manual)** for the reviewed `main` commit. Verify the two image digests can be pulled without adding registry credentials to this root. Set the following values in HCP, not in GitHub Actions or Git:

   | Variable | Value |
   | --- | --- |
   | `TFC_AZURE_PROVIDER_AUTH` (environment) | `true` |
   | `TFC_AZURE_PLAN_CLIENT_ID`, `TFC_AZURE_APPLY_CLIENT_ID` (environment) | Phase-specific Entra client IDs |
   | `tenant_id`, `subscription_id`, `log_analytics_workspace_id` | Sensitive workspace inputs |
   | `api_image`, `web_image` | Full GHCR image references, including the immutable `@sha256:` digests |

4. Review the saved HCP plan for the exact merged commit. The workload plan should create only the Container Apps environment and the two apps, with no changes to shared services. Apply only after separate owner approval of that plan.
5. Verify revision readiness, `/healthz` within the environment, the web proxy's `/v1/status` response, rejection of public traffic, and log delivery. Confirm the budget and state backup coverage after the first state version, before advancing the registry. If an apply fails, reconcile the partial resources and state before retrying. Do not destroy a shared landing-zone root.

## Publish the anonymous web preview

The preview shows the app and bundled listing catalogue without sign-in. It allows only status, listing search, and listing detail reads through the web proxy. Comparisons and all other API paths or write methods are blocked. The API itself remains internal.

1. Publish the reviewed images and update the HCP image digest inputs with `public_demo_enabled` still `false`. Approve that exact private plan separately. From inside the environment, verify that the new web image serves the app, reports no configured provider, allows catalogue reads, and blocks comparison requests at the proxy. Do not enable public ingress against an old web image: it does not enforce the preview allowlist.
2. Set `public_demo_enabled` to `true` in the HCP workspace and review a new saved plan. Expect the environment to permit public network access and only the web app to enable external HTTPS ingress. Stop on replacement, direct API ingress, runtime secrets, or unrelated changes. Apply only after separate approval.
3. From outside Azure, verify the default HTTPS web URL, catalogue reads, blocked comparisons, and inaccessible direct API ingress. Check budget alerts and log ingestion. Azure budgets alert; they do not limit public traffic or stop spend.
4. To close public access, set `public_demo_enabled` back to `false` and review and apply a new plan. Verify the public endpoint no longer serves traffic. Do not roll back to an older web image while public access is on.

Do not attach a Tiingo token to this preview. Any future live-data deployment requires a separate reviewed design and compliance with the [market-data licensing limits](../../README.md#data-licensing).

## Run offline checks

```sh
terraform -chdir=infra/dev fmt -check -recursive
terraform -chdir=infra/dev init -backend=false -input=false -lockfile=readonly
terraform -chdir=infra/dev validate
terraform -chdir=infra/dev test
```

The tests use mocked Azure and do not prove live RBAC, image pull, ingress, or logging behavior.
