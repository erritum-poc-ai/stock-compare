terraform {
  required_version = ">= 1.17.0, < 2.0.0"

  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = ">= 5.16.0, < 6.0.0"
    }
    azapi = {
      source  = "Azure/azapi"
      version = "2.14.0"
    }
  }
}

# The HCP VCS workspace owns state and supplies phase-specific Entra OIDC credentials.
provider "azurerm" {
  features {}

  subscription_id                 = var.subscription_id
  tenant_id                       = var.tenant_id
  use_cli                         = false
  resource_provider_registrations = "none"
}

# Container Apps authentication has no azurerm resource.
provider "azapi" {
  subscription_id            = var.subscription_id
  tenant_id                  = var.tenant_id
  use_cli                    = false
  skip_provider_registration = true
}
