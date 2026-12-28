mock_provider "azurerm" {
  mock_data "azurerm_resource_group" {
    defaults = {
      location = "australiaeast"
    }
  }
}


variables {
  tiingo_secret_enabled = true
  # Synthetic IDs and digests only; these do not refer to deployed resources.
  auth_client_id             = "00000000-0000-0000-0000-000000000003"
  subscription_id            = "00000000-0000-0000-0000-000000000001"
  tenant_id                  = "00000000-0000-0000-0000-000000000002"
  log_analytics_workspace_id = "/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/rg-example/providers/Microsoft.OperationalInsights/workspaces/log-lz-pilot-aue"
  api_image                  = "ghcr.io/erritum-poc-ai/stock-compare-api@sha256:0000000000000000000000000000000000000000000000000000000000000001"
  web_image                  = "ghcr.io/erritum-poc-ai/stock-compare-web@sha256:0000000000000000000000000000000000000000000000000000000000000002"
}

mock_provider "azapi" {}

override_data {
  target = data.azurerm_container_app_environment.green
  values = {
    infrastructure_subnet_id = "/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/rg-stock-compare-dev-aue/providers/Microsoft.Network/virtualNetworks/vnet-stock-compare-green-dev-aue/subnets/aca"
  }
}
override_data {
  target = data.azapi_resource.green_subnet
  values = {
    output = { properties = { serviceEndpoints = [{ service = "Microsoft.KeyVault", provisioningState = "Succeeded" }] } }
  }
}
override_data {
  target = data.azapi_resource.green_auth
  values = {
    output = { properties = {
      platform         = { enabled = true }
      httpSettings     = { requireHttps = true }
      globalValidation = { unauthenticatedClientAction = "RedirectToLoginPage" }
      identityProviders = { azureActiveDirectory = {
        validation = { allowedAudiences = ["00000000-0000-0000-0000-000000000003"] }
        enabled    = true
        registration = {
          clientId     = "00000000-0000-0000-0000-000000000003"
          openIdIssuer = "https://login.microsoftonline.com/00000000-0000-0000-0000-000000000002/v2.0"
        }
      } }
    } }
  }
}

run "off_by_default" {
  command = plan
  assert {
    condition     = length(azurerm_virtual_network.green) == 0 && length(azurerm_container_app_environment.green) == 0 && length(azurerm_container_app.green_web) == 0 && length(azurerm_container_app.green_api) == 0 && length(azurerm_container_app.api.secret) == 1
    error_message = "The default must retain the live API without creating green."
  }
}
run "missing_allocation" {
  command = plan
  variables { migration_stage = "network" }
  expect_failures = [var.migration_vnet_cidr]
}
run "invalid_allocation" {
  command = plan
  variables {
    migration_stage     = "network"
    migration_vnet_cidr = "172.30.0.0/24"
  }
  expect_failures = [var.migration_vnet_cidr]
}
run "keep_original_secret" {
  command = plan
  variables {
    migration_stage       = "network"
    migration_vnet_cidr   = "10.42.0.0/24"
    tiingo_secret_enabled = false
  }
  expect_failures = [azurerm_virtual_network.green]
}
run "network_only" {
  command = plan
  variables {
    migration_stage     = "network"
    migration_vnet_cidr = "10.42.0.0/24"
  }
  assert {
    condition     = length(azurerm_container_app_environment.green) == 1 && length(azurerm_container_app.green_api) == 0 && length(azurerm_container_app.green_web) == 0 && azurerm_subnet.green[0].address_prefixes[0] == "10.42.0.0/26" && azurerm_subnet.green[0].service_endpoint[0].service == "Microsoft.KeyVault" && azurerm_subnet.green[0].delegation[0].service_delegation[0].name == "Microsoft.App/environments"
    error_message = "Stage only the dedicated network and environment."
  }
}
run "private_apps" {
  command = plan
  variables {
    migration_stage     = "private"
    migration_vnet_cidr = "10.42.0.0/24"
  }
  assert {
    condition     = !azurerm_container_app.green_web[0].ingress[0].external_enabled && !azurerm_container_app.green_api[0].ingress[0].external_enabled && azapi_resource.green_auth[0].body.properties.platform.enabled && length(azurerm_container_app.green_api[0].identity) == 0
    error_message = "Stage internally with authentication and no vault identity."
  }
}
run "preview_no_secret" {
  command = plan
  variables {
    migration_stage     = "preview"
    migration_vnet_cidr = "10.42.0.0/24"
  }
  assert {
    condition     = azurerm_container_app.green_web[0].ingress[0].external_enabled && length(azurerm_container_app.green_api[0].secret) == 0
    error_message = "Test sign-in before connecting live data."
  }
}
run "live_reference" {
  command = plan
  variables {
    migration_stage     = "live_test"
    migration_vnet_cidr = "10.42.0.0/24"
  }
  assert {
    condition     = length(azurerm_container_app.green_api[0].secret) == 1 && length(azurerm_container_app.green_api[0].identity) == 1 && length(azurerm_container_app.api.secret) == 1 && !azurerm_container_app.green_api[0].ingress[0].external_enabled && alltrue([for app in [azurerm_container_app.green_api[0], azurerm_container_app.green_web[0]] : app.template[0].min_replicas == 0 && app.template[0].max_replicas == 1 && !app.ingress[0].allow_insecure_connections])
    error_message = "Keep both references, internal API, HTTPS and replica limits."
  }
}
run "reject_invalid_green_auth" {
  command = plan
  variables {
    migration_stage     = "preview"
    migration_vnet_cidr = "10.42.0.0/24"
  }
  override_data {
    target = data.azapi_resource.green_auth
    values = { output = { properties = {} } }
  }
  expect_failures = [data.azapi_resource.green_auth]
}
run "reject_invalid_green_subnet" {
  command = plan
  variables {
    migration_stage     = "preview"
    migration_vnet_cidr = "10.42.0.0/24"
  }
  override_data {
    target = data.azapi_resource.green_subnet
    values = { output = { properties = {} } }
  }
  expect_failures = [data.azapi_resource.green_subnet]
}
run "reject_different_environment_subnet" {
  command = plan
  variables {
    migration_stage     = "private"
    migration_vnet_cidr = "10.42.0.0/24"
  }
  override_data {
    target = data.azurerm_container_app_environment.green
    values = { infrastructure_subnet_id = "/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/rg-stock-compare-dev-aue/providers/Microsoft.Network/virtualNetworks/vnet-stock-compare-green-dev-aue/subnets/wrong" }
  }
  expect_failures = [data.azurerm_container_app_environment.green]
}
