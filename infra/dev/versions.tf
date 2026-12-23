terraform {
  required_version = ">= 1.17.0, < 2.0.0"

  # The native VCS workspace owns state and execution. No CLI cloud binding.
  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = ">= 4.0.0, < 5.0.0"
    }
    azapi = {
      source  = "Azure/azapi"
      version = "2.14.0"
    }
  }
}
