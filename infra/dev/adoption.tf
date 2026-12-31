# Temporary migration for the existing dev sites. Never destroy or recreate.
removed {
  from = azurerm_container_app.api
  lifecycle {
    destroy = false
  }
}

removed {
  from = azurerm_container_app.web
  lifecycle {
    destroy = false
  }
}

import {
  for_each = var.adopt_existing_apps ? local.app_names : {}
  to       = azapi_resource.app[each.key]
  id       = "${data.azurerm_resource_group.workload.id}/providers/Microsoft.App/containerApps/${each.value}?api-version=2025-07-01"
}

variable "adopt_existing_apps" {
  description = "Set false in offline tests only. Keep enabled throughout migration."
  type        = bool
  default     = true
  nullable    = false
}
