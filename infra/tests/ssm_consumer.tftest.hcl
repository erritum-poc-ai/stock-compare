mock_provider "aws" {
  override_during = plan

  mock_data "aws_caller_identity" {
    defaults = {
      account_id = "222222222222"
      arn        = "arn:aws:sts::222222222222:assumed-role/erritum-stock-compare-dev-hcp-deploy-plan/test"
      user_id    = "AROAEXAMPLE:test"
    }
  }

  mock_data "aws_ssm_parameter" {
    defaults = {
      value = "none"
    }
  }
}

mock_provider "aws" {
  alias           = "cloudfront_acm"
  override_during = plan
}

mock_provider "archive" {
  override_during = plan
}

mock_provider "cloudflare" {
  override_during = plan
}

override_data {
  override_during = plan
  target          = data.aws_ssm_parameter.account_id
  values = {
    value = "222222222222"
  }
}

override_data {
  override_during = plan
  target          = data.aws_ssm_parameter.deploy_role_arn
  values = {
    value = "arn:aws:iam::222222222222:role/erritum/hcp-workspaces/erritum-stock-compare-dev-hcp-deploy-apply"
  }
}

override_data {
  override_during = plan
  target          = data.aws_ssm_parameter.plan_role_arn
  values = {
    value = "arn:aws:iam::222222222222:role/erritum/hcp-workspaces/erritum-stock-compare-dev-hcp-deploy-plan"
  }
}

override_data {
  override_during = plan
  target          = data.aws_ssm_parameter.primary_region
  values = {
    value = "ap-southeast-2"
  }
}

override_data {
  override_during = plan
  target          = data.aws_ssm_parameter.shared_vpc_id
  values = {
    value = "none"
  }
}

run "resolves_account_local_ssm_metadata_in_sydney" {
  command = plan

  assert {
    condition     = data.aws_ssm_parameter.primary_region.value == "ap-southeast-2" && data.aws_ssm_parameter.shared_vpc_id.value == "none"
    error_message = "Expected Sydney primary_region and Phase 1 shared_vpc_id = 'none'."
  }

  assert {
    condition     = output.resolved_primary_region == "ap-southeast-2" && output.resolved_shared_vpc_id == "none"
    error_message = "Outputs must expose resolved primary_region and shared_vpc_id."
  }
}

run "rejects_region_mismatch_against_selected_region" {
  command = plan

  variables {
    aws_region = "us-east-1"
  }

  expect_failures = [var.aws_region]
}

run "rejects_ssm_region_mismatch" {
  command = plan

  override_data {
    override_during = plan
    target          = data.aws_ssm_parameter.primary_region
    values = {
      value = "us-east-1"
    }
  }

  expect_failures = [data.aws_ssm_parameter.primary_region]
}
