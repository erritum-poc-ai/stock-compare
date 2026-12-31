# AzureRM 5.16 unconditionally invokes listSecrets on Container App read.
# ARM GET exposes the Key Vault reference without resolving secret values.
locals {
  app_names = {
    api = "ca-stock-compare-api-dev-aue"
    web = "ca-stock-compare-web-dev-aue"
  }
  ports = { api = 3000, web = 8080 }
  app_env = {
    api = concat([
      { name = "HOST", value = "0.0.0.0" },
      { name = "PORT", value = "3000" }
      ], var.tiingo_secret_enabled ? [
      { name = "TIINGO_API_TOKEN", secretRef = "tiingo-api-token" }
    ] : [])
    web = [
      { name = "API_UPSTREAM", value = "https://${local.app_names.api}.internal.${azurerm_container_app_environment.dev.default_domain}" },
      { name = "PUBLIC_PREVIEW", value = "off" }
    ]
  }
}

resource "azapi_resource" "app" {
  for_each  = local.app_names
  type      = "Microsoft.App/containerApps@2025-07-01"
  name      = each.value
  parent_id = data.azurerm_resource_group.workload.id
  location  = local.location
  tags      = local.required_tags

  identity {
    type         = each.key == "api" ? "UserAssigned" : "None"
    identity_ids = each.key == "api" ? [azurerm_user_assigned_identity.app.id] : null
  }

  body = {
    properties = {
      environmentId        = azurerm_container_app_environment.dev.id
      managedEnvironmentId = azurerm_container_app_environment.dev.id
      workloadProfileName  = "Consumption"
      configuration = merge({
        identitySettings     = []
        maxInactiveRevisions = 0
        activeRevisionsMode  = "Single"
        }, each.key == "api" && var.tiingo_secret_enabled ? { secrets = [{
          name        = "tiingo-api-token"
          identity    = azurerm_user_assigned_identity.app.id
          keyVaultUrl = "${azurerm_key_vault.dev.vault_uri}secrets/TIINGO-API-TOKEN"
        }] } : {}, {
        ingress = {
          allowInsecure          = false
          external               = each.key == "web"
          targetPort             = local.ports[each.key]
          transport              = "Auto"
          exposedPort            = 0
          ipSecurityRestrictions = []
          stickySessions         = { affinity = "none" }
          traffic                = [{ latestRevision = true, weight = 100 }]
        }
      })
      template = {
        volumes = []
        scale   = { maxReplicas = 1, cooldownPeriod = 300, pollingInterval = 30 }
        containers = [{
          name      = each.key
          image     = each.key == "api" ? var.api_image : var.web_image
          resources = { cpu = 0.25, memory = "0.5Gi" }
          env       = local.app_env[each.key]
          probes = [for kind in ["Liveness", "Readiness"] : merge({
            type                = kind
            httpGet             = { path = "/healthz", port = local.ports[each.key], scheme = "HTTP", host = "", httpHeaders = [] }
            initialDelaySeconds = kind == "Liveness" ? 1 : 0
            periodSeconds       = kind == "Liveness" ? 30 : 15
            timeoutSeconds      = 5
            failureThreshold    = 3
          }, kind == "Readiness" ? { successThreshold = 3 } : {})]
        }]
      }
    }
  }

  response_export_values = ["properties.configuration.ingress.fqdn"]
  lifecycle {
    prevent_destroy = true
  }
}
