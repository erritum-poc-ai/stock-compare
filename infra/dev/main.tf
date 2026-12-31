locals {
  location            = "australiaeast"
  resource_group_name = "rg-stock-compare-dev-aue"

  required_tags = {
    owner               = "@erritum-poc-ai/platform"
    environment         = "dev"
    cost-centre         = "cc-stock-compare"
    data-classification = "public"
    org                 = "erritum-poc-ai"
    repo                = "stock-compare"
    managed-by          = "terraform"
  }
}

data "azurerm_resource_group" "workload" {
  name = local.resource_group_name

  lifecycle {
    postcondition {
      condition     = self.location == local.location
      error_message = "The platform-managed dev resource group must be in Australia East."
    }
  }
}

resource "azurerm_user_assigned_identity" "app" {
  name                = "id-stock-compare-dev-aue"
  resource_group_name = data.azurerm_resource_group.workload.name
  location            = local.location
  tags                = local.required_tags

  lifecycle {
    prevent_destroy = true
  }
}

resource "azurerm_container_app_environment" "dev" {
  name                = "cae-stock-compare-dev-aue"
  resource_group_name = data.azurerm_resource_group.workload.name
  location            = local.location
  # The platform owns the diagnostic setting and all destination permissions.
  logs_destination      = "azure-monitor"
  public_network_access = "Enabled"
  tags                  = local.required_tags

  workload_profile {
    name                  = "Consumption"
    workload_profile_type = "Consumption"
  }

  lifecycle {
    prevent_destroy = true
  }
}
