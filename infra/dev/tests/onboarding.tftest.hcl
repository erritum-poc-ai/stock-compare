mock_provider "azurerm" {}
mock_provider "azapi" {}

variables {
  # Synthetic IDs and digests used only by the mock provider.
  auth_client_id             = "00000000-0000-0000-0000-000000000003"
  subscription_id            = "00000000-0000-0000-0000-000000000001"
  tenant_id                  = "00000000-0000-0000-0000-000000000002"
  log_analytics_workspace_id = "/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/rg-lz-pilot-mgmt-aue/providers/Microsoft.OperationalInsights/workspaces/log-lz-pilot-aue"
  api_image                  = "ghcr.io/erritum-poc-ai/stock-compare-api@sha256:0000000000000000000000000000000000000000000000000000000000000001"
  web_image                  = "ghcr.io/erritum-poc-ai/stock-compare-web@sha256:0000000000000000000000000000000000000000000000000000000000000002"
}

run "dev_pilot_scope_and_constraints" {
  command = plan

  assert {
    condition     = local.location == "australiaeast" && local.resource_group_name == "rg-stock-compare-dev-aue"
    error_message = "The root must target the dedicated dev pilot resource group in Australia East."
  }

  assert {
    condition = local.required_tags == {
      owner               = "@erritum-poc-ai/platform"
      environment         = "dev"
      cost-centre         = "cc-stock-compare"
      data-classification = "public"
      org                 = "erritum-poc-ai"
      repo                = "stock-compare"
      managed-by          = "terraform"
    }
    error_message = "The dev pilot tags must match the registry and landing-zone ADR-0006."
  }

  assert {
    condition     = azurerm_container_app_environment.dev.location == "australiaeast"
    error_message = "Container App Environment must stay inside australiaeast."
  }

  assert {
    condition     = azurerm_container_app.api.template[0].min_replicas == 0 && azurerm_container_app.api.template[0].max_replicas == 1
    error_message = "API must scale between 0 and 1 replicas to preserve the in-memory RequestBudget constraint."
  }

  assert {
    condition     = azurerm_container_app.api.ingress[0].allow_insecure_connections == false
    error_message = "API ingress must enforce HTTPS only."
  }

  assert {
    condition     = azurerm_container_app.web.ingress[0].allow_insecure_connections == false
    error_message = "Web ingress must enforce HTTPS only."
  }

  assert {
    condition     = anytrue([for e in azurerm_container_app.api.template[0].container[0].env : e.name == "TIINGO_API_TOKEN" && e.secret_name == "tiingo-api-token"])
    error_message = "TIINGO_API_TOKEN must come from the Key Vault secret reference, never a literal value."
  }

  assert {
    condition     = azurerm_container_app.api.ingress[0].external_enabled == false
    error_message = "The API holds a live data token and must not be reachable from the internet."
  }

  assert {
    condition     = azapi_update_resource.web_auth.body.properties.platform.enabled && azapi_update_resource.web_auth.body.properties.globalValidation.unauthenticatedClientAction == "RedirectToLoginPage"
    error_message = "The public web app must require Microsoft sign-in."
  }

  assert {
    condition     = azurerm_key_vault.dev.rbac_authorization_enabled == true && azurerm_key_vault.dev.purge_protection_enabled == true
    error_message = "Key Vault must use RBAC authorization and purge protection."
  }
}

run "reject_placeholder_subscription" {
  command = plan

  variables {
    subscription_id = "REPLACE_ME_SUBSCRIPTION_ID"
  }

  expect_failures = [var.subscription_id]
}

run "reject_placeholder_tenant" {
  command = plan

  variables {
    tenant_id = "REPLACE_ME_TENANT_ID"
  }

  expect_failures = [var.tenant_id]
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
