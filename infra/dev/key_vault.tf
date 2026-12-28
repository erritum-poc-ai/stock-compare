# Read the deployed network independently of the planned environment. A subnet ID
# in the allowlist alone does not prove the live API can use that route.
data "azurerm_container_app_environment" "current" {
  count               = length(var.vault_app_subnets)
  name                = local.environment_name
  resource_group_name = local.resource_group_name
}

data "azapi_resource" "vault_subnet" {
  count                  = length(var.vault_app_subnets)
  type                   = "Microsoft.Network/virtualNetworks/subnets@2024-05-01"
  resource_id            = one(var.vault_app_subnets)
  response_export_values = ["properties.serviceEndpoints"]
}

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
      condition = length(var.vault_app_subnets) == 0 ? !var.tiingo_secret_enabled : (
        try(lower(data.azurerm_container_app_environment.current[0].infrastructure_subnet_id) == lower(one(var.vault_app_subnets)), false) &&
        try(anytrue([for endpoint in data.azapi_resource.vault_subnet[0].output.properties.serviceEndpoints :
          lower(endpoint.service) == "microsoft.keyvault" && endpoint.provisioningState == "Succeeded"
        ]), false)
      )
      error_message = "Vault access requires the deployed environment subnet with a provisioned Microsoft.KeyVault endpoint. Stop and plan a parallel migration if the environment lacks VNet integration."
    }
  }
}
