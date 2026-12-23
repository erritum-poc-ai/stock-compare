# Globally unique RBAC Key Vault for future runtime secrets (e.g., TIINGO_API_TOKEN).
# Secret values are NEVER managed in Terraform state or Git; add them directly in
# Azure Key Vault (az keyvault secret set / Portal) after the live-data gate is approved.
# Key Vault Secrets User for id-stock-compare-dev-aue is assigned out-of-band by the
# platform owner so the Terraform apply identity needs no roleAssignments/write permission.
resource "azurerm_key_vault" "dev" {
  name                       = var.key_vault_name
  location                   = local.location
  resource_group_name        = data.azurerm_resource_group.workload.name
  tenant_id                  = var.tenant_id
  sku_name                   = "standard"
  rbac_authorization_enabled = true
  purge_protection_enabled   = true
  soft_delete_retention_days = 7
  tags                       = local.required_tags
}
