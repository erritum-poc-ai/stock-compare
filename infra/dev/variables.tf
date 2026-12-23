variable "subscription_id" {
  description = "Approved pilot subscription ID. Set only in the HCP workspace."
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
  description = "ARM resource ID of the central pilot Log Analytics workspace (log-lz-pilot-aue). Set only in the HCP workspace."
  type        = string
  sensitive   = true
  nullable    = false

  validation {
    condition = can(regex(
      "^/subscriptions/[0-9a-fA-F-]{36}/resourceGroups/[^/]+/providers/Microsoft\\.OperationalInsights/workspaces/[^/]+$",
      var.log_analytics_workspace_id
    ))
    error_message = "log_analytics_workspace_id must be a valid Log Analytics workspace ARM resource ID."
  }
}

variable "api_image" {
  description = "Immutable GHCR container image reference for the API pinned by SHA-256 digest."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^ghcr\\.io/erritum-poc-ai/stock-compare-api@sha256:[0-9a-f]{64}$", var.api_image))
    error_message = "api_image must be a digest-pinned ghcr.io/erritum-poc-ai/stock-compare-api image (@sha256:<64 hex>)."
  }
}

variable "web_image" {
  description = "Immutable GHCR container image reference for the Expo web export pinned by SHA-256 digest."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^ghcr\\.io/erritum-poc-ai/stock-compare-web@sha256:[0-9a-f]{64}$", var.web_image))
    error_message = "web_image must be a digest-pinned ghcr.io/erritum-poc-ai/stock-compare-web image (@sha256:<64 hex>)."
  }
}

variable "cors_allowed_origins" {
  description = "Exact allowed web origin(s) for API CORS (comma-separated). CORS is not authentication."
  type        = string
  default     = "http://localhost:8081"
  nullable    = false

  validation {
    condition     = length(trimspace(var.cors_allowed_origins)) > 0 && !strcontains(var.cors_allowed_origins, "*")
    error_message = "cors_allowed_origins must be non-empty and must not contain wildcards."
  }
}

variable "key_vault_name" {
  description = "Globally unique RBAC Key Vault name (3-24 chars, alphanumeric and hyphens)."
  type        = string
  default     = "kv-stock-cmp-dev-aue"
  nullable    = false

  validation {
    condition     = can(regex("^[a-zA-Z][a-zA-Z0-9-]{1,22}[a-zA-Z0-9]$", var.key_vault_name))
    error_message = "key_vault_name must be 3-24 characters, start with a letter, end with alphanumeric, and contain only letters, digits, or hyphens."
  }
}

variable "api_allowed_cidr" {
  description = "Only source range allowed to reach the API (owner's public IPv4, /32). Set only in HCP Terraform."
  type        = string
  sensitive   = true
  nullable    = false

  validation {
    condition     = can(cidrhost(var.api_allowed_cidr, 0)) && endswith(var.api_allowed_cidr, "/32")
    error_message = "api_allowed_cidr must be a single IPv4 address in /32 form."
  }
}
