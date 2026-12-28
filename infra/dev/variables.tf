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

variable "key_vault_name" {
  description = "Globally unique RBAC Key Vault name (3-24 chars, alphanumeric and hyphens)."
  type        = string
  default     = "kv-stock-cmp2-dev-aue"
  nullable    = false

  validation {
    condition     = can(regex("^[a-zA-Z][a-zA-Z0-9-]{1,22}[a-zA-Z0-9]$", var.key_vault_name))
    error_message = "key_vault_name must be 3-24 characters, start with a letter, end with alphanumeric, and contain only letters, digits, or hyphens."
  }
}

variable "auth_client_id" {
  description = "Client ID of the single-tenant Entra app used for web sign-in. Set only in HCP Terraform."
  type        = string
  sensitive   = true
  nullable    = false

  validation {
    condition     = can(regex("^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$", var.auth_client_id))
    error_message = "auth_client_id must be an application (client) UUID."
  }
}

variable "tiingo_secret_enabled" {
  description = "Attach the Key Vault TIINGO-API-TOKEN secret reference to the API Container App. Enable only after Entra sign-in is verified and the secret and Key Vault Secrets User role assignment exist."
  type        = bool
  default     = false
  nullable    = false
}

variable "vault_operator_ips" {
  description = "Temporary operator public IPv4 addresses in /32 notation."
  type        = set(string)
  default     = []
  nullable    = false

  validation {
    condition     = alltrue([for ip in var.vault_operator_ips : can(cidrnetmask(ip)) && endswith(ip, "/32")])
    error_message = "Only individual operator IPv4 addresses with a /32 prefix are permitted."
  }
}

variable "vault_app_subnets" {
  description = "The single dedicated subnet used by the deployed Container Apps environment."
  type        = set(string)
  default     = []
  nullable    = false

  validation {
    condition     = length(var.vault_app_subnets) <= 1 && alltrue([for id in var.vault_app_subnets : can(regex("(?i)^/subscriptions/${var.subscription_id}/resourceGroups/[^/]+/providers/Microsoft[.]Network/virtualNetworks/[^/]+/subnets/[^/]+$", id))])
    error_message = "Supply at most one full app subnet ID in the workload subscription."
  }
}
