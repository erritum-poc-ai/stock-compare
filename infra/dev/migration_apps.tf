resource "azurerm_container_app_environment" "green" {
  count                      = local.green ? 1 : 0
  infrastructure_subnet_id   = azurerm_subnet.green[0].id
  name                       = local.green_env
  resource_group_name        = data.azurerm_resource_group.workload.name
  location                   = local.location
  logs_destination           = "log-analytics"
  log_analytics_workspace_id = var.log_analytics_workspace_id
  public_network_access      = "Enabled"
  tags                       = local.required_tags

  workload_profile {
    name                  = "Consumption"
    workload_profile_type = "Consumption"
  }

  lifecycle {
    prevent_destroy = true
  }
}

# Stateless API with optional live Tiingo data. The token stays in Key Vault
# (never in Terraform state), and the API is reachable only inside the environment.
resource "azurerm_container_app" "green_api" {
  count                        = local.green_apps ? 1 : 0
  name                         = "ca-stock-compare-api-g-dev-aue"
  container_app_environment_id = azurerm_container_app_environment.green[0].id
  resource_group_name          = data.azurerm_resource_group.workload.name
  revision_mode                = "Single"
  workload_profile_name        = "Consumption"
  tags                         = local.required_tags

  dynamic "identity" {
    for_each = local.green_secret ? [1] : []
    content {
      type         = "UserAssigned"
      identity_ids = [azurerm_user_assigned_identity.app.id]
    }
  }

  dynamic "secret" {
    for_each = local.green_secret ? [1] : []
    content {
      name                = "tiingo-api-token"
      identity            = azurerm_user_assigned_identity.app.id
      key_vault_secret_id = "${azurerm_key_vault.dev.vault_uri}secrets/TIINGO-API-TOKEN"
    }
  }

  template {
    min_replicas = 0
    max_replicas = 1

    container {
      name   = "api"
      image  = var.api_image
      cpu    = 0.25
      memory = "0.5Gi"

      env {
        name  = "HOST"
        value = "0.0.0.0"
      }

      env {
        name  = "PORT"
        value = "3000"
      }

      dynamic "env" {
        for_each = local.green_secret ? [1] : []
        content {
          name        = "TIINGO_API_TOKEN"
          secret_name = "tiingo-api-token"
        }
      }

      liveness_probe {
        transport               = "HTTP"
        port                    = 3000
        path                    = "/healthz"
        interval_seconds        = 30
        timeout                 = 5
        failure_count_threshold = 3
      }

      readiness_probe {
        transport               = "HTTP"
        port                    = 3000
        path                    = "/healthz"
        interval_seconds        = 15
        timeout                 = 5
        failure_count_threshold = 3
      }
    }
  }

  ingress {
    allow_insecure_connections = false
    external_enabled           = false
    target_port                = 3000
    transport                  = "auto"

    traffic_weight {
      latest_revision = true
      percentage      = 100
    }
  }

  lifecycle {
    prevent_destroy = true
  }
}

# Static Expo web export served by unprivileged nginx on port 8080 behind
# Microsoft Entra ID sign-in. PUBLIC_PREVIEW=off allows /v1/comparisons once
# authenticated by Entra Easy Auth.
resource "azurerm_container_app" "green_web" {
  count                        = local.green_apps ? 1 : 0
  name                         = local.green_web
  container_app_environment_id = azurerm_container_app_environment.green[0].id
  resource_group_name          = data.azurerm_resource_group.workload.name
  revision_mode                = "Single"
  workload_profile_name        = "Consumption"
  tags                         = local.required_tags

  template {
    min_replicas = 0
    max_replicas = 1

    container {
      name   = "web"
      image  = var.web_image
      cpu    = 0.25
      memory = "0.5Gi"

      env {
        name  = "API_UPSTREAM"
        value = "https://${azurerm_container_app.green_api[0].name}.internal.${azurerm_container_app_environment.green[0].default_domain}"
      }

      env {
        name  = "PUBLIC_PREVIEW"
        value = "off"
      }

      liveness_probe {
        transport               = "HTTP"
        port                    = 8080
        path                    = "/healthz"
        interval_seconds        = 30
        timeout                 = 5
        failure_count_threshold = 3
      }

      readiness_probe {
        transport               = "HTTP"
        port                    = 8080
        path                    = "/healthz"
        interval_seconds        = 15
        timeout                 = 5
        failure_count_threshold = 3
      }
    }
  }

  ingress {
    allow_insecure_connections = false
    external_enabled           = local.green_external
    target_port                = 8080
    transport                  = "auto"

    traffic_weight {
      latest_revision = true
      percentage      = 100
    }
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "azapi_resource" "green_auth" {
  count                  = local.green_apps ? 1 : 0
  type                   = "Microsoft.App/containerApps/authConfigs@2024-03-01"
  name                   = "current"
  parent_id              = azurerm_container_app.green_web[0].id
  response_export_values = []
  lifecycle {
    prevent_destroy = true
  }
  body = {
    properties = {
      platform = { enabled = true }
      globalValidation = {
        unauthenticatedClientAction = "RedirectToLoginPage"
        redirectToProvider          = "azureactivedirectory"
      }
      identityProviders = {
        azureActiveDirectory = {
          enabled = true
          registration = {
            clientId     = var.auth_client_id
            openIdIssuer = "https://login.microsoftonline.com/${var.tenant_id}/v2.0"
          }
          validation = { allowedAudiences = [var.auth_client_id] }
        }
      }
      # The sign-in layer rejects browser POSTs whose Origin or Referer is not
      # listed here, including the app's own comparison requests.
      login = {
        allowedExternalRedirectUrls = ["https://${local.green_web}.${azurerm_container_app_environment.green[0].default_domain}"]
      }
      httpSettings = { requireHttps = true }
    }
  }
}
