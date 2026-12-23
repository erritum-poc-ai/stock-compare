# Globally unique RBAC Key Vault for future runtime secrets (e.g., TIINGO_API_TOKEN).
# Secret values are NEVER managed in Terraform state or Git; add them directly in
# Azure Key Vault (az keyvault secret set / Portal) after the live-data gate is approved.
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

resource "azurerm_role_assignment" "app_kv_secrets_user" {
  scope                = azurerm_key_vault.dev.id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = azurerm_user_assigned_identity.app.principal_id
}
