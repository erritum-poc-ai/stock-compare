mock_provider "azurerm" {
  mock_data "azurerm_container_app_environment" {
    defaults = { infrastructure_subnet_id = "/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/example/providers/Microsoft.Network/virtualNetworks/dev/subnets/api" }
  }

  mock_data "azurerm_resource_group" {
    defaults = {
      location = "australiaeast"
    }
  }
}

mock_provider "azapi" {
  mock_data "azapi_resource" {
    defaults = {
      output = { properties = { serviceEndpoints = [{ service = "Microsoft.KeyVault", provisioningState = "Succeeded" }] } }
    }
  }
}

variables {
  # Synthetic IDs and digests only; these do not refer to deployed resources.
  auth_client_id             = "00000000-0000-0000-0000-000000000003"
  subscription_id            = "00000000-0000-0000-0000-000000000001"
  tenant_id                  = "00000000-0000-0000-0000-000000000002"
  log_analytics_workspace_id = "/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/rg-example/providers/Microsoft.OperationalInsights/workspaces/log-lz-pilot-aue"
  api_image                  = "ghcr.io/erritum-poc-ai/stock-compare-api@sha256:0000000000000000000000000000000000000000000000000000000000000001"
  web_image                  = "ghcr.io/erritum-poc-ai/stock-compare-web@sha256:0000000000000000000000000000000000000000000000000000000000000002"
}

run "private_entra_stage1_without_secret" {
  command = plan

  assert {
    condition = (
      data.azurerm_resource_group.workload.name == "rg-stock-compare-dev-aue" &&
      azurerm_container_app_environment.dev.location == "australiaeast" &&
      azurerm_container_app_environment.dev.logs_destination == "log-analytics" &&
      azurerm_container_app_environment.dev.log_analytics_workspace_id == var.log_analytics_workspace_id
    )
    error_message = "Dev must be in its dedicated Australia East group and use the central log workspace."
  }

  assert {
    condition = (
      azurerm_container_app.web.ingress[0].external_enabled &&
      !azurerm_container_app.web.ingress[0].allow_insecure_connections &&
      !azurerm_container_app.api.ingress[0].external_enabled &&
      !azurerm_container_app.api.ingress[0].allow_insecure_connections
    )
    error_message = "Only the web app may have external HTTPS ingress; the API must remain internal."
  }

  assert {
    condition = (
      azapi_update_resource.web_auth.body.properties.platform.enabled &&
      azapi_update_resource.web_auth.body.properties.globalValidation.unauthenticatedClientAction == "RedirectToLoginPage" &&
      azapi_update_resource.web_auth.body.properties.httpSettings.requireHttps
    )
    error_message = "The web app must require Microsoft Entra ID sign-in over HTTPS."
  }

  assert {
    condition = (
      anytrue([for item in azurerm_container_app.web.template[0].container[0].env : item.name == "PUBLIC_PREVIEW" && item.value == "off"]) &&
      length(azurerm_container_app.api.secret) == 0 &&
      !anytrue([for item in azurerm_container_app.api.template[0].container[0].env : item.name == "TIINGO_API_TOKEN"])
    )
    error_message = "Stage 1 must disable the anonymous proxy allowlist behind Entra auth and omit TIINGO_API_TOKEN until the secret exists."
  }

  assert {
    condition = (
      one(azurerm_key_vault.dev.network_acls).default_action == "Deny" &&
      one(azurerm_key_vault.dev.network_acls).bypass == "None" &&
      length(one(azurerm_key_vault.dev.network_acls).ip_rules) == 0 &&
      azurerm_key_vault.dev.rbac_authorization_enabled &&
      azurerm_key_vault.dev.purge_protection_enabled &&
      azurerm_key_vault.dev.soft_delete_retention_days == 7
    )
    error_message = "Key Vault must use RBAC authorization, purge protection, and 7-day soft delete."
  }

  assert {
    condition = alltrue([for app in [azurerm_container_app.api, azurerm_container_app.web] :
      app.workload_profile_name == "Consumption" && app.template[0].min_replicas == 0 && app.template[0].max_replicas == 1
    ])
    error_message = "Use scale-to-zero Consumption with a one-replica limit for both apps to preserve the in-memory RequestBudget constraint."
  }

  assert {
    condition = alltrue([for tags in [
      azurerm_container_app_environment.dev.tags,
      azurerm_container_app.api.tags,
      azurerm_container_app.web.tags,
      azurerm_key_vault.dev.tags,
      azurerm_user_assigned_identity.app.tags
      ] : tags == tomap({
        owner               = "@erritum-poc-ai/platform"
        environment         = "dev"
        cost-centre         = "cc-stock-compare"
        data-classification = "public"
        org                 = "erritum-poc-ai"
        repo                = "stock-compare"
        managed-by          = "terraform"
    })])
    error_message = "All workload resources must carry the seven landing-zone tags."
  }
}

run "stage2_wires_key_vault_secret_ref" {
  command = plan

  variables {
    vault_app_subnets     = ["/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/example/providers/Microsoft.Network/virtualNetworks/dev/subnets/api"]
    tiingo_secret_enabled = true
  }

  assert {
    condition = (
      length(azurerm_container_app.api.secret) == 1 &&
      anytrue([for item in azurerm_container_app.api.template[0].container[0].env : item.name == "TIINGO_API_TOKEN" && item.secret_name == "tiingo-api-token"])
    )
    error_message = "Stage 2 must inject TIINGO_API_TOKEN from the Key Vault secret reference, never a literal value."
  }
}

run "reject_unapproved_resource_group_location" {
  command = plan

  override_data {
    target = data.azurerm_resource_group.workload
    values = { location = "eastus" }
  }

  expect_failures = [data.azurerm_resource_group.workload]
}

run "reject_cross_subscription_logs" {
  command = plan

  variables {
    log_analytics_workspace_id = "/subscriptions/00000000-0000-0000-0000-000000000009/resourceGroups/rg-example/providers/Microsoft.OperationalInsights/workspaces/log-lz-pilot-aue"
  }

  expect_failures = [var.log_analytics_workspace_id]
}

run "reject_placeholder_tenant" {
  command = plan

  variables {
    tenant_id = "REPLACE_ME_TENANT_ID"
  }

  expect_failures = [var.tenant_id]
}

run "reject_placeholder_auth_client_id" {
  command = plan

  variables {
    auth_client_id = "REPLACE_ME_AUTH_CLIENT_ID"
  }

  expect_failures = [var.auth_client_id]
}

run "reject_floating_api_image_tag" {
  command = plan

  variables {
    api_image = "ghcr.io/erritum-poc-ai/stock-compare-api:latest"
  }

  expect_failures = [var.api_image]
}

run "reject_floating_web_image_tag" {
  command = plan

  variables {
    web_image = "ghcr.io/erritum-poc-ai/stock-compare-web:latest"
  }

  expect_failures = [var.web_image]
}

run "reject_secret_without_app_network" {
  command = plan
  variables {
    tiingo_secret_enabled = true
  }
  expect_failures = [azurerm_key_vault.dev]
}

run "reject_broad_vault_access" {
  command = plan
  variables {
    vault_operator_ips = ["0.0.0.0/0"]
  }
  expect_failures = [var.vault_operator_ips]
}

run "reject_unattached_vault_subnet" {
  command = plan
  variables {
    tiingo_secret_enabled = true
    vault_app_subnets     = ["/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/example/providers/Microsoft.Network/virtualNetworks/dev/subnets/api-other"]
  }
  expect_failures = [azurerm_key_vault.dev]
}

run "reject_unready_service_endpoint" {
  command = plan
  variables {
    tiingo_secret_enabled = true
    vault_app_subnets     = ["/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/example/providers/Microsoft.Network/virtualNetworks/dev/subnets/api"]
  }
  override_data {
    target = data.azapi_resource.vault_subnet
    values = {
      output = { properties = { serviceEndpoints = [{ service = "Microsoft.KeyVault", provisioningState = "Updating" }] } }
    }
  }
  expect_failures = [azurerm_key_vault.dev]
}
