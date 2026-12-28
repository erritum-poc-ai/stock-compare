# Stock Compare Azure dev (private, Entra ID)

Owner-only deployment in `australiaeast` (`rg-stock-compare-dev-aue`) designed for the free Tiingo Starter plan (D20).

- **Web:** HTTPS-only external ingress behind **Microsoft Entra ID sign-in** (single-tenant, assignment required, no client secret). Proxies `/v1/` on the same origin to the internal API (`PUBLIC_PREVIEW=off`).
- **API:** internal ingress only, 0 to 1 replicas (preserves the in-memory request budget). When `tiingo_secret_enabled = true`, reads `TIINGO_API_TOKEN` from Key Vault via the user-assigned managed identity.
- **Not managed here:** resource group, Entra pipeline identities and roles, the sign-in app registration, `Key Vault Secrets User` role assignment, secret values, and the budget.

## Vault firewall rollout

The firewall denies all traffic by default, including trusted service bypass. Before applying to an existing environment, verify that the app uses a dedicated VNet subnet with the Microsoft.KeyVault service endpoint. Set its full resource ID as the sole entry in `vault_app_subnets` and confirm the managed identity can resolve a test reference through that path. This configuration does not provision the VNet. If the existing Container Apps environment lacks VNet integration, stop and plan a separate migration. Keep its destroy protection enabled.

For provisioning, temporarily set `vault_operator_ips` to the operator’s public IPv4 /32 in HCP. Remove it after the write. Check that unauthorized networks are denied and the app can still refresh its secret. Keep RBAC in place.

### Existing live environment

Keep the existing secret reference enabled throughout. A successful CI mock plan does not establish the network path. With a read-only Azure identity in the dev subscription, inspect the environment before changing HCP inputs. Keep resource IDs private.

```sh
subnet=$(az containerapp env show --name cae-stock-compare-dev-aue \
  --resource-group rg-stock-compare-dev-aue \
  --query properties.vnetConfiguration.infrastructureSubnetId -o tsv) || exit 1
test -n "$subnet" || { echo "Stop. A parallel environment is required."; exit 1; }
az network vnet subnet show --ids "$subnet" \
  --query "serviceEndpoints[?service=='Microsoft.KeyVault'].provisioningState" -o tsv
```

Require a Succeeded result and read permission on the environment and subnet for the HCP plan identity. Terraform checks the deployed attachment and endpoint independently. Reject a plan that would replace the environment, change the identity, remove the API secret or expose the API.

If there is no attachment, keep the existing environment running. In a separately approved migration, allocate a dedicated non-overlapping subnet delegated to Microsoft.App/environments with the Microsoft.KeyVault endpoint. Create a parallel workload-profiles environment, then stage the internal API and Entra-protected web app there. Register the new callback before cutover. Verify sign-in, comparison, secret refresh and denial from an unapproved network with a test vault before moving traffic. Retain the previous route for rollback until the new path is verified. Do not repoint this root at a different environment or remove prevent_destroy as a shortcut.

## Staged rollout

1. **Out-of-band prerequisites (platform owner, journaled first):**
   - Create single-tenant Entra app `stock-compare-dev-web-auth` (no client secret, ID-token issuance on, redirect URI `https://<web-fqdn>/.auth/login/aad/callback`, assignment required, owner assigned).
   - Enable authentication on `ca-stock-compare-web-dev-aue` via Azure CLI so `authConfigs/current` exists before Terraform updates it.
   - Ensure the apply identity role covers user-assigned identities, Key Vault vault management (no data access), and Container Apps auth configs on `rg-stock-compare-dev-aue`.
   - Set `auth_client_id` (sensitive) in HCP Terraform workspace `stock-compare-dev`. Remove any obsolete `public_demo_enabled` variable.
2. **Stage 1 (`tiingo_secret_enabled = false`, default):**
   - Review and separately approve the saved HCP plan. Expect Key Vault + managed identity creation, web updated to `PUBLIC_PREVIEW=off` with Entra sign-in config, and API updated with the managed identity (no secret yet).
   - Verify unauthenticated requests redirect to Microsoft sign-in (or return `401` for non-browser requests), and signed-in access works.
3. **Stage 2 (`tiingo_secret_enabled = true`):**
   - Out-of-band: assign `Key Vault Secrets User` on the vault to `id-stock-compare-dev-aue`.
   - Out-of-band: temporarily grant a person `Key Vault Secrets Officer`, write `TIINGO-API-TOKEN` directly to Key Vault (never in chat, Git, or Terraform state), and remove the temporary role immediately.
   - Set `tiingo_secret_enabled = true` in HCP Terraform, review and separately approve the saved plan.
   - Verify signed-in `/v1/status` reports `configured: true` and a comparison succeeds, while signed-out requests remain blocked.

| HCP variable | Value |
| --- | --- |
| `TFC_AZURE_PROVIDER_AUTH` (env) | `true` |
| `TFC_AZURE_PLAN_CLIENT_ID`, `TFC_AZURE_APPLY_CLIENT_ID` (env, sensitive) | Pipeline identities |
| `tenant_id`, `subscription_id`, `log_analytics_workspace_id`, `auth_client_id` (sensitive) | Set privately |
| `vault_app_subnets` | HCL list containing the verified full subnet ID when using the secret |
| `vault_operator_ips` | Empty except during an approved temporary operator grant |
| `tiingo_secret_enabled` | `false` until Stage 2 secret & role are in place |

Image digests (`api_image`, `web_image`) live in [`images.auto.tfvars.json`](./images.auto.tfvars.json). Whenever app/core code merges to `main`, `publish-ghcr-images.yml` builds changed images, pushes the updated digests to `chore/update-ghcr-digests`, and posts a one-click PR link in the job summary (keeps the org's Actions PR-creation ban intact, zero HCP tokens in GitHub). Keep `api_image` and `web_image` unset as HCP workspace variables so the tracked file stays authoritative.

## Offline checks

```sh
terraform -chdir=infra/dev fmt -check -recursive
terraform -chdir=infra/dev init -backend=false -input=false -lockfile=readonly
terraform -chdir=infra/dev validate
terraform -chdir=infra/dev test
```

The [data-licensing limits](../../README.md#data-licensing) still apply: keep access strictly owner-only on Tiingo Starter.
