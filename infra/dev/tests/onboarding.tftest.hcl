mock_provider "azurerm" {
  mock_data "azurerm_resource_group" {
    defaults = {
      location = "australiaeast"
      id       = "/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/rg-stock-compare-dev-aue"
    }
  }
}

mock_provider "azapi" {}

variables {
  adopt_existing_apps = false
  # Synthetic IDs and digests only; these do not refer to deployed resources.
  auth_client_id  = "00000000-0000-0000-0000-000000000003"
  subscription_id = "00000000-0000-0000-0000-000000000001"
  tenant_id       = "00000000-0000-0000-0000-000000000002"
  api_image       = "ghcr.io/erritum-poc-ai/stock-compare-api@sha256:0000000000000000000000000000000000000000000000000000000000000001"
  web_image       = "ghcr.io/erritum-poc-ai/stock-compare-web@sha256:0000000000000000000000000000000000000000000000000000000000000002"
}

run "private_entra_stage1_without_secret" {
  command = plan

  assert {
    condition = (
      data.azurerm_resource_group.workload.name == "rg-stock-compare-dev-aue" &&
      azurerm_container_app_environment.dev.location == "australiaeast" &&
      azurerm_container_app_environment.dev.logs_destination == "azure-monitor" &&
      azurerm_container_app_environment.dev.log_analytics_workspace_id == null
    )
    error_message = "Dev must be in its dedicated Australia East group and send logs to Azure Monitor without a workspace key."
  }

  assert {
    condition = (
      azapi_resource.app["web"].body.properties.configuration.ingress.external &&
      !azapi_resource.app["web"].body.properties.configuration.ingress.allowInsecure &&
      !azapi_resource.app["api"].body.properties.configuration.ingress.external &&
      !azapi_resource.app["api"].body.properties.configuration.ingress.allowInsecure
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
      anytrue([for item in azapi_resource.app["web"].body.properties.template.containers[0].env : item.name == "PUBLIC_PREVIEW" && item.value == "off"]) &&
      length(azapi_resource.app["api"].body.properties.configuration.secrets) == 0 &&
      !anytrue([for item in azapi_resource.app["api"].body.properties.template.containers[0].env : item.name == "TIINGO_API_TOKEN"])
    )
    error_message = "Stage 1 must disable the anonymous proxy allowlist behind Entra auth and omit TIINGO_API_TOKEN until the secret exists."
  }

  assert {
    condition = (
      azurerm_key_vault.dev.rbac_authorization_enabled &&
      azurerm_key_vault.dev.purge_protection_enabled &&
      azurerm_key_vault.dev.soft_delete_retention_days == 7
    )
    error_message = "Key Vault must use RBAC authorization, purge protection, and 7-day soft delete."
  }

  assert {
    condition = alltrue([for app in [azapi_resource.app["api"], azapi_resource.app["web"]] :
      app.body.properties.workloadProfileName == "Consumption" && app.body.properties.template.scale.minReplicas == 0 && app.body.properties.template.scale.maxReplicas == 1
    ])
    error_message = "Use scale-to-zero Consumption with a one-replica limit for both apps to preserve the in-memory RequestBudget constraint."
  }

  assert {
    condition = alltrue([for tags in [
      azurerm_container_app_environment.dev.tags,
      azapi_resource.app["api"].tags,
      azapi_resource.app["web"].tags,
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
    tiingo_secret_enabled = true
  }

  assert {
    condition = (
      length(azapi_resource.app["api"].body.properties.configuration.secrets) == 1 &&
      anytrue([for item in azapi_resource.app["api"].body.properties.template.containers[0].env : item.name == "TIINGO_API_TOKEN" && try(item.secretRef, "") == "tiingo-api-token"])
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

run "only_api_uses_vault_identity" {
  command = plan
  variables {
    tiingo_secret_enabled = true
  }
  override_resource {
    target          = azurerm_user_assigned_identity.app
    override_during = plan
    values = {
      id = "/subscriptions/00000000-0000-0000-0000-000000000001/resourceGroups/rg-example/providers/Microsoft.ManagedIdentity/userAssignedIdentities/example"
    }
  }
  override_resource {
    target          = azurerm_key_vault.dev
    override_during = plan
    values = {
      vault_uri = "https://example.vault.azure.net/"
    }
  }
  assert {
    condition = (
      length(azapi_resource.app["web"].identity) == 0 &&
      length(azapi_resource.app["web"].body.properties.configuration.secrets) == 0 &&
      !anytrue([for entry in azapi_resource.app["web"].body.properties.template.containers[0].env : entry.name == "TIINGO_API_TOKEN"]) &&
      azapi_resource.app["api"].identity[0].type == "UserAssigned" &&
      one(azapi_resource.app["api"].identity[0].identity_ids) == azurerm_user_assigned_identity.app.id &&
      one(azapi_resource.app["api"].body.properties.configuration.secrets).identity == azurerm_user_assigned_identity.app.id &&
      one(azapi_resource.app["api"].body.properties.configuration.secrets).keyVaultUrl == "https://example.vault.azure.net/secrets/TIINGO-API-TOKEN" &&
      !can(one(azapi_resource.app["api"].body.properties.configuration.secrets).value) &&
      alltrue([for entry in azapi_resource.app["api"].body.properties.template.containers[0].env :
        entry.name != "TIINGO_API_TOKEN" || (try(entry.secretRef, "") == "tiingo-api-token" && !can(entry.value))
      ])
    )
    error_message = "Only the API may use the managed identity and versionless vault reference. Never pass literal token values."
  }
}

run "preserve_pinned_images_and_health_checks" {
  command = plan

  assert {
    condition = alltrue([for name, app in azapi_resource.app :
      app.body.properties.template.containers[0].image == (name == "api" ? var.api_image : var.web_image) &&
      app.body.properties.configuration.activeRevisionsMode == "Single" &&
      app.body.properties.configuration.ingress.targetPort == (name == "api" ? 3000 : 8080) &&
      length(app.body.properties.template.containers[0].probes) == 2 &&
      alltrue([for probe in app.body.properties.template.containers[0].probes :
        probe.httpGet.port == app.body.properties.configuration.ingress.targetPort &&
        probe.httpGet.path == "/healthz"
      ])
    ])
    error_message = "Preserve the reviewed images, single-revision routing and health probes for both apps."
  }
}
