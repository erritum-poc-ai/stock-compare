locals {
  environment_name    = "cae-stock-compare-dev-aue"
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
  name                       = local.environment_name
  infrastructure_subnet_id   = one(var.vault_app_subnets)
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
resource "azurerm_container_app" "api" {
  name                         = "ca-stock-compare-api-dev-aue"
  container_app_environment_id = azurerm_container_app_environment.dev.id
  resource_group_name          = data.azurerm_resource_group.workload.name
  revision_mode                = "Single"
  workload_profile_name        = "Consumption"
  tags                         = local.required_tags

  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.app.id]
  }

  dynamic "secret" {
    for_each = var.tiingo_secret_enabled ? [1] : []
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
        for_each = var.tiingo_secret_enabled ? [1] : []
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
resource "azurerm_container_app" "web" {
  name                         = "ca-stock-compare-web-dev-aue"
  container_app_environment_id = azurerm_container_app_environment.dev.id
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
        value = "https://${azurerm_container_app.api.name}.internal.${azurerm_container_app_environment.dev.default_domain}"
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
    external_enabled           = true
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
