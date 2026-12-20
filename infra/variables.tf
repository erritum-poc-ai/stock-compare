variable "selected_region" {
  description = "Approved selected AWS Region for the stock-compare dev project."
  type        = string
  default     = "ap-southeast-2"
}

variable "aws_region" {
  description = "Target AWS Region; must match the project's approved selected_region."
  type        = string
  default     = "ap-southeast-2"

  validation {
    condition     = var.aws_region == var.selected_region && can(regex("^[a-z][a-z0-9]*(-[a-z0-9]+)+-[0-9]+$", var.aws_region))
    error_message = "aws_region must match the approved selected_region."
  }
}

variable "repo_name" {
  description = "Exact GitHub repository slug in erritum-poc-ai."
  type        = string
  default     = "stock-compare"
}

variable "owner" {
  description = "Owning GitHub team for mandatory governance tags."
  type        = string
  default     = "@erritum-poc-ai/platform"
}

variable "environment" {
  description = "Target deployment environment."
  type        = string
  default     = "dev"

  validation {
    condition     = contains(["dev", "staging", "prod", "sandbox"], var.environment)
    error_message = "environment must be one of: dev, staging, prod, sandbox."
  }
}

variable "cost_centre" {
  description = "FinOps cost-centre code matching landing-zone-aws registry/repos.yaml."
  type        = string
  default     = "cc-stock-compare"
}

variable "data_classification" {
  description = "Data classification tier."
  type        = string
  default     = "public"

  validation {
    condition     = contains(["public", "internal", "confidential", "restricted"], var.data_classification)
    error_message = "data_classification must be one of: public, internal, confidential, restricted."
  }
}

variable "enable_public_dev_api" {
  description = "Opt-in Slice 4B: provision the throttled public synthetic-only dev API (Lambda nodejs26.x + API Gateway HTTP API + CloudWatch alarms). Keep false until the apply IAM policy is updated."
  type        = bool
  default     = false
}

variable "api_allowed_cors_origins" {
  description = "Exact browser origins permitted to call the public dev API via CORS (e.g. your Amplify Gen 3 dev URL)."
  type        = list(string)
  default     = ["http://localhost:8081"]

  validation {
    condition     = length(var.api_allowed_cors_origins) > 0 && alltrue([for o in var.api_allowed_cors_origins : can(regex("^https?://[^/*\\s]+$", o))])
    error_message = "api_allowed_cors_origins must contain one or more explicit http(s) origins without wildcards or trailing slashes."
  }
}

variable "api_throttling_rate_limit" {
  description = "API Gateway HTTP API steady-state requests per second cap to protect the USD 20/month dev budget."
  type        = number
  default     = 5

  validation {
    condition     = var.api_throttling_rate_limit >= 1 && var.api_throttling_rate_limit <= 50
    error_message = "api_throttling_rate_limit must be between 1 and 50 requests per second for dev."
  }
}

variable "api_throttling_burst_limit" {
  description = "API Gateway HTTP API burst concurrency cap."
  type        = number
  default     = 10

  validation {
    condition     = var.api_throttling_burst_limit >= 1 && var.api_throttling_burst_limit <= 100
    error_message = "api_throttling_burst_limit must be between 1 and 100 for dev."
  }
}

variable "api_reserved_concurrency" {
  description = "Optional Lambda reserved concurrent executions cap (null uses unreserved account pool; set e.g. 5 if account quota allows)."
  type        = number
  default     = null

  validation {
    condition     = var.api_reserved_concurrency == null || (var.api_reserved_concurrency >= 1 && var.api_reserved_concurrency <= 20)
    error_message = "api_reserved_concurrency must be null or between 1 and 20 for dev."
  }
}

variable "api_log_retention_days" {
  description = "CloudWatch Logs retention period (days) for Lambda and API Gateway access logs."
  type        = number
  default     = 14
}

variable "enable_public_dev_web" {
  description = "Opt-in Slice 4B: provision 100% Terraform static web hosting (private S3 bucket + CloudFront OAC with SPA fallback). Keep false until the apply IAM policy is updated."
  type        = bool
  default     = false
}

variable "cloudflare_zone_id" {
  description = "Optional 32-hex Cloudflare Zone ID (supplied privately via HCP workspace variable) to create custom-domain ACM certificates and Cloudflare DNS records."
  type        = string
  default     = null
  sensitive   = true

  validation {
    condition     = var.cloudflare_zone_id == null || can(regex("^[0-9a-f]{32}$", var.cloudflare_zone_id))
    error_message = "cloudflare_zone_id must be null or a 32-character lowercase hexadecimal Cloudflare zone ID."
  }
}

variable "web_hostname" {
  description = "Optional custom FQDN for the public dev web SPA (e.g. dev.stock-compare.example.com). Requires cloudflare_zone_id and enable_public_dev_web = true."
  type        = string
  default     = null
}

variable "api_hostname" {
  description = "Optional custom FQDN for the public dev API (e.g. api-dev.stock-compare.example.com). Requires cloudflare_zone_id and enable_public_dev_api = true."
  type        = string
  default     = null
}

variable "publish_ssm_deploy_targets" {
  description = "Opt-in: publish runtime deploy targets under /erritum/repos/<repo>/<env>/deploy/* in account-local SSM Parameter Store for keyless GitHub Actions discovery. Enable after attaching the ssm-deploy-targets IAM profile in workload-account-baseline."
  type        = bool
  default     = false
}
