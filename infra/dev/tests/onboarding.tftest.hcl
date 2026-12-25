mock_provider "azurerm" {
  mock_data "azurerm_resource_group" {
    defaults = {
      location = "australiaeast"
    }
  }
}

variables {
  # Synthetic IDs and digests only; these do not refer to deployed resources.
  subscription_id            = "00000000-0000-0000-0000-000000000001"
  tenant_id                  = "00000000-0000-0000-0000-000000000002"
  log_analytics_workspace_id = "/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/rg-example/providers/Microsoft.OperationalInsights/workspaces/log-lz-pilot-aue"
  api_image                  = "ghcr.io/erritum-poc-ai/stock-compare-api@sha256:0000000000000000000000000000000000000000000000000000000000000001"
  web_image                  = "ghcr.io/erritum-poc-ai/stock-compare-web@sha256:0000000000000000000000000000000000000000000000000000000000000002"
}

run "private_dev_foundation" {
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
      azurerm_container_app_environment.dev.public_network_access == "Disabled" &&
      alltrue([for app in [azurerm_container_app.api, azurerm_container_app.web] :
        !app.ingress[0].external_enabled && !app.ingress[0].allow_insecure_connections
      ])
    )
    error_message = "The bootstrap must not accept public or plaintext ingress."
  }

  assert {
    condition = alltrue([for app in [azurerm_container_app.api, azurerm_container_app.web] :
      app.workload_profile_name == "Consumption" && app.template[0].min_replicas == 0 && app.template[0].max_replicas == 1
    ])
    error_message = "Use scale-to-zero Consumption with a one-replica limit for both apps."
  }

  assert {
    condition = (
      length(azurerm_container_app.api.secret) == 0 &&
      length(azurerm_container_app.web.secret) == 0 &&
      toset([for item in azurerm_container_app.api.template[0].container[0].env : item.name]) == toset(["HOST", "PORT"])
    )
    error_message = "The health-only bootstrap must not configure a Tiingo token or any app secret."
  }

  assert {
    condition = alltrue([for tags in [azurerm_container_app_environment.dev.tags, azurerm_container_app.api.tags, azurerm_container_app.web.tags] : tags == tomap({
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

run "public_demo_exposes_only_web" {
  command = plan

  variables {
    public_demo_enabled = true
  }

  assert {
    condition = (
      azurerm_container_app_environment.dev.public_network_access == "Enabled" &&
      azurerm_container_app.web.ingress[0].external_enabled &&
      !azurerm_container_app.web.ingress[0].allow_insecure_connections &&
      !azurerm_container_app.api.ingress[0].external_enabled &&
      !azurerm_container_app.api.ingress[0].allow_insecure_connections
    )
    error_message = "The opt-in preview may expose only the HTTPS web ingress, not the API."
  }

  assert {
    condition = (
      length(azurerm_container_app.api.secret) == 0 &&
      length(azurerm_container_app.web.secret) == 0 &&
      toset([for item in azurerm_container_app.api.template[0].container[0].env : item.name]) == toset(["HOST", "PORT"]) &&
      anytrue([for item in azurerm_container_app.web.template[0].container[0].env : item.name == "PUBLIC_PREVIEW" && item.value == "on"])
    )
    error_message = "The preview must enable the web proxy allowlist and must not load market-data credentials."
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
