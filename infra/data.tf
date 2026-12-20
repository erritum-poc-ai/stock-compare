# Account-local SSM Parameter Store lookups published into this workload project
# by landing-zone-aws/terraform/modules/workload-account-baseline/.
# Never use terraform_remote_state against landing-zone workspaces (ADR 0002).

locals {
  lz_ssm_prefix = "/erritum/repos/${var.repo_name}/${var.environment}"
}

data "aws_caller_identity" "current" {}

data "aws_ssm_parameter" "account_id" {
  name = "${local.lz_ssm_prefix}/account_id"
}

data "aws_ssm_parameter" "deploy_role_arn" {
  name = "${local.lz_ssm_prefix}/deploy_role_arn"
}

data "aws_ssm_parameter" "plan_role_arn" {
  name = "${local.lz_ssm_prefix}/plan_role_arn"
}

data "aws_ssm_parameter" "primary_region" {
  name = "${local.lz_ssm_prefix}/primary_region"

  lifecycle {
    postcondition {
      condition     = self.value == var.aws_region
      error_message = "The workload Region published in SSM does not match the configured AWS Region."
    }
  }
}

data "aws_ssm_parameter" "shared_vpc_id" {
  name = "${local.lz_ssm_prefix}/shared_vpc_id"
}

check "account_id_matches_landing_zone" {
  assert {
    condition     = data.aws_caller_identity.current.account_id == data.aws_ssm_parameter.account_id.value
    error_message = "Authenticated AWS account does not match the account published in landing-zone SSM."
  }
}
