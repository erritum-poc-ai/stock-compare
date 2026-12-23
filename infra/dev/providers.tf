# HCP supplies phase-specific OIDC credentials; do not set client or token fields here.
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
