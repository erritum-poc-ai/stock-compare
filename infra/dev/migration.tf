# Additive resources only. The original environment, routes and vault stay in place.
variable "migration_stage" {
  type        = string
  default     = "off"
  nullable    = false
  description = "Advance one reviewed plan at a time: off, network, private, preview, live_test. No stage switches traffic."
  validation {
    condition     = contains(["off", "network", "private", "preview", "live_test"], var.migration_stage)
    error_message = "Select a documented migration stage."
  }
}

variable "migration_vnet_cidr" {
  type        = string
  default     = null
  description = "Platform-approved non-overlapping 10.x.x.0/24. The first /26 is dedicated to Container Apps."
  validation {
    condition = var.migration_vnet_cidr == null ? var.migration_stage == "off" : try(
      startswith(var.migration_vnet_cidr, "10.") && endswith(var.migration_vnet_cidr, ".0/24") &&
    cidrsubnet(var.migration_vnet_cidr, 0, 0) == var.migration_vnet_cidr, false)
    error_message = "Supply a canonical, reserved 10.x.x.0/24 before enabling migration."
  }
}

locals {
  green           = var.migration_stage != "off"
  green_apps      = contains(["private", "preview", "live_test"], var.migration_stage)
  green_external  = contains(["preview", "live_test"], var.migration_stage)
  green_secret    = var.migration_stage == "live_test"
  green_env       = "cae-stock-compare-green-dev-aue"
  green_web       = "ca-stock-compare-web-g-dev-aue"
  green_vnet      = "vnet-stock-compare-green-dev-aue"
  green_rg_id     = "/subscriptions/${var.subscription_id}/resourceGroups/${local.resource_group_name}"
  green_subnet_id = "${local.green_rg_id}/providers/Microsoft.Network/virtualNetworks/${local.green_vnet}/subnets/aca"
}

resource "azurerm_virtual_network" "green" {
  count               = local.green ? 1 : 0
  name                = local.green_vnet
  resource_group_name = data.azurerm_resource_group.workload.name
  location            = local.location
  address_space       = [var.migration_vnet_cidr]
  tags                = local.required_tags
  lifecycle {
    prevent_destroy = true
    precondition {
      condition     = var.tiingo_secret_enabled
      error_message = "Preserve the existing API secret reference during migration."
    }
  }
}

resource "azurerm_subnet" "green" {
  count                           = local.green ? 1 : 0
  name                            = "aca"
  resource_group_name             = data.azurerm_resource_group.workload.name
  virtual_network_name            = azurerm_virtual_network.green[0].name
  address_prefixes                = [cidrsubnet(var.migration_vnet_cidr, 2, 0)]
  default_outbound_access_enabled = false
  delegation {
    name = "container-apps"
    service_delegation {
      name    = "Microsoft.App/environments"
      actions = ["Microsoft.Network/virtualNetworks/subnets/join/action"]
    }
  }
  service_endpoint {
    service = "Microsoft.KeyVault"
  }
  lifecycle {
    prevent_destroy = true
  }
}

# Read by fixed name so skipping the network stage fails before creating apps.
data "azurerm_container_app_environment" "green" {
  count               = local.green_apps ? 1 : 0
  name                = local.green_env
  resource_group_name = local.resource_group_name
  lifecycle {
    postcondition {
      condition     = try(lower(self.infrastructure_subnet_id) == lower(local.green_subnet_id), false)
      error_message = "Verify the deployed green environment subnet before staging apps."
    }
  }
}

data "azapi_resource" "green_subnet" {
  count                  = local.green_apps ? 1 : 0
  resource_id            = local.green_subnet_id
  type                   = "Microsoft.Network/virtualNetworks/subnets@2024-05-01"
  response_export_values = ["properties.serviceEndpoints"]
  lifecycle {
    postcondition {
      condition = try(anytrue([for ep in self.output.properties.serviceEndpoints :
      lower(ep.service) == "microsoft.keyvault" && ep.provisioningState == "Succeeded"]), false)
      error_message = "Wait for the Key Vault service endpoint to succeed."
    }
  }
}

# Check deployed Easy Auth independently before allowing external web ingress.
data "azapi_resource" "green_auth" {
  count                  = local.green_external ? 1 : 0
  resource_id            = "${local.green_rg_id}/providers/Microsoft.App/containerApps/${local.green_web}/authConfigs/current"
  type                   = "Microsoft.App/containerApps/authConfigs@2024-03-01"
  response_export_values = ["properties.platform.enabled", "properties.globalValidation", "properties.identityProviders.azureActiveDirectory.enabled", "properties.identityProviders.azureActiveDirectory.registration.clientId", "properties.identityProviders.azureActiveDirectory.registration.openIdIssuer", "properties.identityProviders.azureActiveDirectory.validation.allowedAudiences", "properties.httpSettings.requireHttps"]
  lifecycle {
    postcondition {
      condition = try(
        self.output.properties.platform.enabled &&
        self.output.properties.httpSettings.requireHttps &&
        self.output.properties.globalValidation.unauthenticatedClientAction == "RedirectToLoginPage" &&
        length(coalesce(try(self.output.properties.globalValidation.excludedPaths, null), [])) == 0 &&
        self.output.properties.identityProviders.azureActiveDirectory.enabled &&
        toset(self.output.properties.identityProviders.azureActiveDirectory.validation.allowedAudiences) == toset([var.auth_client_id]) &&
        self.output.properties.identityProviders.azureActiveDirectory.registration.clientId == var.auth_client_id &&
      self.output.properties.identityProviders.azureActiveDirectory.registration.openIdIssuer == "https://login.microsoftonline.com/${var.tenant_id}/v2.0", false)
      error_message = "Confirm tenant-specific Easy Auth is deployed and requires login before exposing green."
    }
  }
}
