# Completed dev Container Apps migration

The [approved migration](https://app.terraform.io/app/erritum-poc-ai/workspaces/stock-compare-dev/runs/run-FGHxngwa2HTMMn3v)
moved both existing apps from AzureRM to AzAPI in state serial 12.
Terraform imported the same Azure resource IDs and left the deployed images
unchanged. The [refreshed plan](https://app.terraform.io/app/erritum-poc-ai/workspaces/stock-compare-dev/runs/run-wiyqhxca4F5r5UaE)
showed no changes.

Keep the plan identity read-only. AzAPI reads app metadata without calling
ListSecrets. The API continues to use a Key Vault reference.

The one-time import and removal blocks have been retired. Returning to
AzureRM requires a separately reviewed reverse state migration. For an
image rollback, change only the image digests and review the resulting plan.
