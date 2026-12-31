# Review-only migration of dev Container Apps

[AzureRM 5.16.0](https://github.com/hashicorp/terraform-provider-azurerm/blob/v5.16.0/internal/services/containerapps/resources/container_app/r_read.go#L82-L87)
always calls ListSecrets during Container App refresh. The Reader must not
have this permission. Use AzAPI ARM GET for both applications. Leave the
environment, user-assigned identity, vault and auth configuration in place.
This migration needs no privileged root because it never resolves secret values.

1. Verify current read-only metadata, deployed image digests, working directory,
   plan identity, Key Vault references and a recoverable backup. Stop on
   any inline secret or unmanaged application settings. Keep refresh on.
2. Build a separate review archive with the currently deployed image digests
   in images.auto.tfvars.json. Main contains pending updates from #122.
   Verify the actual digests before using the previous tracked file.
3. Request a speculative plan first. Keep adopt_existing_apps enabled.
   The two removed blocks release AzureRM addresses without destroying
   resources. The imports adopt exactly those two ARM IDs at AzAPI addresses.
   [Terraform 1.17.3](https://github.com/hashicorp/terraform/blob/v1.17.3/internal/terraform/node_resource_plan_orphan.go#L153)
   avoids a duplicate read of the retired resource addresses.
4. Require two forget operations, two imports and zero cloud writes.
   Reject creates, updates, replacements, destroys, changes to auth, ingress,
   identity, secrets, traffic, tags, probes or unrelated resources. Reconcile
   provider defaults against actual ARM responses before proceeding.
   Mock tests skip imports and cannot prove a real migration is write-free.
5. Obtain separate owner approval for the exact saved adoption plan. If
   anything changes before approval, discard and re-plan. Before applying,
   rollback simply means discarding the plan. After adoption, avoid reverting
   to the AzureRM configuration without a reviewed reverse state migration.
6. Verify a clean refreshed plan, app health and sign-in. Remove adoption.tf
   and the test-only variable setting after verified adoption. Promote the
   new images separately using a freshly reviewed, owner-approved plan.
