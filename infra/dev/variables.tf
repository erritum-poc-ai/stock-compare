variable "subscription_id" {
  description = "Approved dev subscription ID. Set only in the HCP workspace."
  type        = string
  sensitive   = true
  nullable    = false

  validation {
    condition     = can(regex("^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$", var.subscription_id))
    error_message = "subscription_id must be an Azure subscription UUID."
  }
}

variable "tenant_id" {
  description = "Approved Entra tenant ID. Set only in the HCP workspace."
  type        = string
  sensitive   = true
  nullable    = false

  validation {
    condition     = can(regex("^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$", var.tenant_id))
    error_message = "tenant_id must be an Entra tenant UUID."
  }
}

variable "log_analytics_workspace_id" {
  description = "ARM resource ID of the landing zone's central Log Analytics workspace, in the dev subscription. Set only in HCP."
  type        = string
  sensitive   = true
  nullable    = false

  validation {
    condition = startswith(
      lower(var.log_analytics_workspace_id),
      "/subscriptions/${lower(var.subscription_id)}/resourcegroups/"
      ) && can(regex(
        "^/subscriptions/[^/]+/resourcegroups/[^/]+/providers/microsoft\\.operationalinsights/workspaces/log-lz-pilot-aue$",
        lower(var.log_analytics_workspace_id)
    ))
    error_message = "Use the full ARM ID of log-lz-pilot-aue in the approved dev subscription."
  }
}

variable "public_demo_enabled" {
  description = "Allow anonymous HTTPS access to the read-only web preview. Enable only after verifying the preview image on internal ingress."
  type        = bool
  default     = false
  nullable    = false
}

variable "api_image" {
  description = "Digest-pinned GHCR image of the Stock Compare API."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^ghcr\\.io/erritum-poc-ai/stock-compare-api@sha256:[0-9a-f]{64}$", var.api_image))
    error_message = "Use the stock-compare-api GHCR image pinned by SHA-256 digest."
  }
}

variable "web_image" {
  description = "Digest-pinned GHCR image of the Stock Compare Expo web export."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^ghcr\\.io/erritum-poc-ai/stock-compare-web@sha256:[0-9a-f]{64}$", var.web_image))
    error_message = "Use the stock-compare-web GHCR image pinned by SHA-256 digest."
  }
}
