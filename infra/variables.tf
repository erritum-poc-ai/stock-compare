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
