data "azurerm_resource_group" "workload" {
  name = local.resource_group_name
}

resource "azurerm_user_assigned_identity" "app" {
  name                = "id-stock-compare-dev-aue"
  resource_group_name = data.azurerm_resource_group.workload.name
  location            = local.location
  tags                = local.required_tags
}

resource "azurerm_container_app_environment" "dev" {
  name                       = "cae-stock-compare-dev-aue"
  resource_group_name        = data.azurerm_resource_group.workload.name
  location                   = local.location
  log_analytics_workspace_id = var.log_analytics_workspace_id
  tags                       = local.required_tags

  # The plan identity cannot read the central workspace, so the provider cannot
  # resolve this ID on refresh and would report a change on every plan.
  lifecycle {
    ignore_changes = [log_analytics_workspace_id]
  }

  workload_profile {
    name                  = "Consumption"
    workload_profile_type = "Consumption"
  }
}

# Stateless API with live Tiingo data. The token stays in Key Vault (never in
# Terraform state), and the API is reachable only inside the environment.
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

  secret {
    name                = "tiingo-api-token"
    identity            = azurerm_user_assigned_identity.app.id
    key_vault_secret_id = "${azurerm_key_vault.dev.vault_uri}secrets/TIINGO-API-TOKEN"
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

      env {
        name        = "TIINGO_API_TOKEN"
        secret_name = "tiingo-api-token"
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
}

# Static Expo web export served by unprivileged nginx on port 8080, which also
# proxies /v1/ to the internal API.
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
}
