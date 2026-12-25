locals {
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

resource "azurerm_container_app_environment" "dev" {
  name                       = "cae-stock-compare-dev-aue"
  resource_group_name        = data.azurerm_resource_group.workload.name
  location                   = local.location
  logs_destination           = "log-analytics"
  log_analytics_workspace_id = var.log_analytics_workspace_id
  public_network_access      = var.public_demo_enabled ? "Enabled" : "Disabled"
  tags                       = local.required_tags

  workload_profile {
    name                  = "Consumption"
    workload_profile_type = "Consumption"
  }
}

# No runtime credentials during bootstrap. Entra sign-in and live data need separate review.
resource "azurerm_container_app" "api" {
  name                         = "ca-stock-compare-api-dev-aue"
  container_app_environment_id = azurerm_container_app_environment.dev.id
  resource_group_name          = data.azurerm_resource_group.workload.name
  revision_mode                = "Single"
  workload_profile_name        = "Consumption"
  tags                         = local.required_tags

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
        value = "on"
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
    external_enabled           = var.public_demo_enabled
    target_port                = 8080
    transport                  = "auto"

    traffic_weight {
      latest_revision = true
      percentage      = 100
    }
  }
}
