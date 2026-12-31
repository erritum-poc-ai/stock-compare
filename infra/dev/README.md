# Stock Compare Azure dev (private, Entra ID)

Owner-only deployment in `australiaeast` (`rg-stock-compare-dev-aue`) designed for the free Tiingo Starter plan (D20).

- **Web:** HTTPS-only external ingress behind **Microsoft Entra ID sign-in** (single-tenant, assignment required, no client secret). Proxies `/v1/` on the same origin to the internal API (`PUBLIC_PREVIEW=off`).
- **API:** internal ingress only, 0 to 1 replicas (preserves the in-memory request budget). When `tiingo_secret_enabled = true`, reads `TIINGO_API_TOKEN` from Key Vault via the user-assigned managed identity.
- **Not managed here:** resource group, Entra pipeline identities and roles, the sign-in app registration, `Key Vault Secrets User` role assignment, secret values, and the budget.

## Dev vault risk decision — 28 December 2026

The owner accepts the network exposure of the existing dedicated dev vault to avoid new infrastructure charges. Azure accepts connections from all networks. Access to secret values still requires authentication and authorization. A compromised authorized identity could use the public endpoint from elsewhere. This finding remains open as an accepted risk. Keep scanner results visible. Reassess before additional users, production workloads, additional secrets, new network capacity or any suspected compromise.

Keep the existing live API reference enabled. Leave the firewall and network migration proposals (#89 and #91) unapplied. This environment has no attached subnet. A deny rule could interrupt refresh. Do not remove the API reference to work around this. The vault uses Azure RBAC, purge protection, soft delete and a Terraform destroy guard while the resource block remains present. Keep the vault dedicated to the one app secret because the API identity can read all secrets at vault scope.

### Access review without new services

From this directory, run `python3 review_vault.py` with Azure CLI signed into the approved subscription and read access to the vault, identity and role assignments. It reads management metadata only and prints counts and grouped role information. Exit 1 indicates incomplete evidence. Exit 2 flags a protection or app assignment mismatch. Exit 0 covers only the checked settings and visible direct and inherited assignments to the API principal. Counts at the two scopes overlap. The grouped review deduplicates assignment IDs, shows built-in roles and hides custom names, IDs, conditions and identities. Potential permissions reflect selected role operations after exclusions. A conditional grant may be narrower. The review does not resolve group membership, deny assignments or eligible roles. An absent network ACL means the Azure default allows all networks when public access is enabled. The report describes configuration without testing connectivity. A count of other grants is a review queue, not evidence of excessive access.

- Inspect **Access control (IAM)** privately at vault, secret and parent scopes. Verify the API identity has only Key Vault Secrets User at vault scope. Check effective group memberships, custom roles, eligible assignments, broad administration rights and who can attach the identity. Confirm the web and pipeline identities cannot read secrets. Remove temporary writer access once its purpose ends, after verifying the principal and impact. Never revoke an inherited assignment based only on counts.
- Review existing Azure Activity Log entries for role assignment writes/deletes, vault changes and changes to the app or its identity. Use existing platform metrics for request failures. Activity Log covers management events and cannot establish who read a secret. No paid diagnostic exports, alerts or new logging resources are added. Review after access changes and monthly. On suspected compromise, escalate, review access, rotate the token securely and confirm authenticated app health.
- For a safeguards-only Terraform plan, expect zero Azure changes. Reject any destructive action or access change. Keep identifiers, credentials, logs and state private.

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
| `tenant_id`, `subscription_id`, `auth_client_id` (sensitive) | Set privately |
| `tiingo_secret_enabled` | `false` until Stage 2 secret & role are in place |

Image digests (`api_image`, `web_image`) live in [`images.auto.tfvars.json`](./images.auto.tfvars.json). Whenever app/core code merges to `main`, `publish-ghcr-images.yml` builds changed images, pushes the updated digests to `chore/update-ghcr-digests-<source-sha>`, and posts a one-click PR link in the job summary (keeps the org's Actions PR-creation ban intact, zero HCP tokens in GitHub). Keep `api_image` and `web_image` unset as HCP workspace variables so the tracked file stays authoritative.

### Promote a reviewed digest update

1. Check the newest publication against the digest PR and its source manifest.
   Merge only after checks pass. Record the merged commit and change approval.
2. Verify the workspace trigger mode. For API-driven execution, package the
   reviewed merge with `git archive --format=tar.gz -o ../stock-dev.tar.gz <merge-sha> infra/dev`
   from the repository root. Keep the working directory at `infra/dev`. Upload
   with automatic queueing off and request one saved plan with refresh enabled
   and auto-apply off. If a VCS plan exists, verify its revision before queuing
   anything else.
3. If Container App refresh returns a 403 for `listSecrets/action`, stop.
   Keep the plan identity read-only and retain refresh. The platform owner
   must reconcile provider behavior with the
   [Azure identity boundary](https://github.com/erritum-poc-ai/landing-zone-azure/blob/main/docs/stock-compare-dev-pilot.md#manual-platform-steps).
   Isolate any required privileged refresh in an owner-operated platform
   root with separate state and reviewed ownership transfer. Do not manage
   a Container App from two roots.
4. Verify only intended image changes and no replacements, obtain approval
   for that exact saved plan, then check the signed-out and owner flows above.
   Keep the deployment tracker open until verification succeeds.

## Offline checks

```sh
terraform -chdir=infra/dev fmt -check -recursive
terraform -chdir=infra/dev init -backend=false -input=false -lockfile=readonly
terraform -chdir=infra/dev validate
terraform -chdir=infra/dev test
```

The [data-licensing limits](../../README.md#data-licensing) still apply: keep access strictly owner-only on Tiingo Starter.

### Manual Azure security review

In GitHub Settings → Secrets and variables → Actions → Variables, add these repository variables.

- `AZURE_SECURITY_CLIENT_ID` — Application (client) ID from the Entra app registration `stock-compare-security-reader`.
- `AZURE_TENANT_ID` — Directory (tenant) ID on the same Overview page.
- `AZURE_SUBSCRIPTION_ID` — Subscription ID on the Overview page of `rg-stock-compare-dev-aue`.

Use a GitHub OIDC federated credential for this repository's main branch and Reader on the dev resource group only. No client secret or secret data access is needed. Protect main and review workflow edits because any eligible main job with OIDC permission can use this trust.

After merge, select Actions → Azure security review → Run workflow on main. Check both review steps. A login failure can indicate a mismatch between the federated credential subject and GitHub's actual OIDC subject. Never print tokens for troubleshooting.

By default the job reads management metadata and reports counts and check outcomes. A pass leaves the accepted public vault exposure and manual IAM review above open. Check Entra enterprise application assignment requirements and assigned users separately. Resource group Reader cannot establish those directory settings. The job consumes GitHub Actions minutes.

## Platform-managed logging

The environment sends console and system logs to Azure Monitor. The landing
zone team owns the diagnostic setting and its destination. Never grant either
application Terraform identity access to workspace keys. Remove the obsolete
`log_analytics_workspace_id` HCP variable during migration. Coordinate the
in-place environment change with the platform operator, verify both log
categories at the destination and stop if a plan would replace the environment.

For post-migration evidence, run **Azure security review** on main with
**Require recent console and system log delivery** enabled. The additional
resource-context Azure Monitor query requests only counts and latest event
times, scoped to the environment after cutover and within the past 24 hours.
It requires an unambiguous workload workspace and both log streams. Quiet
periods, missing tables and restricted access can leave delivery unverified.
No workspace keys or additional roles are required by the workflow itself.

Review the full source revision and Git blob IDs in `image-inputs.txt` before promoting digests. Discard stale branches. Changes to CI actions, Docker inputs and the image allowlist require manual review of the exact upstream revision.
