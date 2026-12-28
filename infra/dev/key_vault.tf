# Globally unique RBAC Key Vault for the owner-only TIINGO-API-TOKEN runtime secret.
# Secret values are NEVER managed in Terraform state or Git; add them directly in
# Azure Key Vault after Entra sign-in is verified live.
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

  network_acls {
    default_action             = "Deny"
    bypass                     = "None"
    ip_rules                   = var.vault_operator_ips
    virtual_network_subnet_ids = var.vault_app_subnets
  }

  lifecycle {
    precondition {
      condition     = !var.tiingo_secret_enabled || length(var.vault_app_subnets) > 0
      error_message = "Verify a Key Vault service endpoint on the app subnet before enabling the secret."
    }
  }
}
