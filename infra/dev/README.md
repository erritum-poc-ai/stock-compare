# Azure dev re-onboarding

**Status:** Proposed health-only bootstrap. Merging this configuration does not deploy it or reactivate landing-zone membership.

This root describes two scale-to-zero Container Apps in `australiaeast`. Both apps use HTTPS-only internal ingress. The environment blocks public network access. The web container proxies `/v1/` to the API within the environment. This stage creates no Key Vault or runtime identity and uses no Tiingo token. It does not make the app available to web or mobile users.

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

## Enable owner access and live data later

Install and verify assignment-required Entra sign-in before opening web ingress. Keep the API internal. Check that an unauthenticated request cannot reach the API through the web proxy, including comparison requests. Only then attach a Tiingo token from an approved RBAC Key Vault through a managed identity. Do not restore a retired vault or re-enable a former secret as part of this bootstrap. The [market-data licensing limits](../../README.md#data-licensing) still apply: no public or shared access to live data.

## Run offline checks

```sh
terraform -chdir=infra/dev fmt -check -recursive
terraform -chdir=infra/dev init -backend=false -input=false -lockfile=readonly
terraform -chdir=infra/dev validate
terraform -chdir=infra/dev test
```

The tests use mocked Azure and do not prove live RBAC, image pull, ingress, or logging behavior.
