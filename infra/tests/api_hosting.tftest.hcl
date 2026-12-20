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

  mock_data "aws_iam_policy_document" {
    defaults = {
      json = "{\"Version\":\"2012-10-17\",\"Statement\":[]}"
    }
  }
}

mock_provider "aws" {
  alias           = "cloudfront_acm"
  override_during = plan
}

mock_provider "archive" {
  override_during = plan

  mock_data "archive_file" {
    defaults = {
      output_path         = ".terraform/mock.zip"
      output_base64sha256 = "mockhash=="
    }
  }
}

mock_provider "cloudflare" {
  override_during = plan
}

override_data {
  override_during = plan
  target          = data.aws_ssm_parameter.account_id
  values          = { value = "222222222222" }
}

override_data {
  override_during = plan
  target          = data.aws_ssm_parameter.primary_region
  values          = { value = "ap-southeast-2" }
}

run "disabled_by_default_creates_zero_hosting_resources" {
  command = plan

  assert {
    condition     = length(aws_lambda_function.api) == 0 && length(aws_apigatewayv2_api.api) == 0 && length(aws_s3_bucket.web) == 0 && length(aws_cloudfront_distribution.web) == 0 && length(cloudflare_dns_record.web) == 0 && length(aws_ssm_parameter.deploy_targets) == 0
    error_message = "Slice 4B must create zero billable web, API, DNS, or deploy-target SSM resources by default."
  }
}

run "enabled_public_dev_api_and_web_enforce_throttling_oac_and_dns_only_records" {
  command = plan

  override_resource {
    override_during = plan
    target          = aws_acm_certificate.web[0]
    values = {
      arn = "arn:aws:acm:us-east-1:222222222222:certificate/11111111-1111-1111-1111-111111111111"
      domain_validation_options = [{
        domain_name           = "dev.stock-compare.example.invalid"
        resource_record_name  = "_acme.dev.stock-compare.example.invalid."
        resource_record_type  = "CNAME"
        resource_record_value = "_validate.acm-validations.aws."
      }]
    }
  }

  override_resource {
    override_during = plan
    target          = aws_acm_certificate.api[0]
    values = {
      arn = "arn:aws:acm:ap-southeast-2:222222222222:certificate/22222222-2222-2222-2222-222222222222"
      domain_validation_options = [{
        domain_name           = "api-dev.stock-compare.example.invalid"
        resource_record_name  = "_acme.api-dev.stock-compare.example.invalid."
        resource_record_type  = "CNAME"
        resource_record_value = "_validate-api.acm-validations.aws."
      }]
    }
  }

  variables {
    enable_public_dev_api      = true
    enable_public_dev_web      = true
    publish_ssm_deploy_targets = true
    cloudflare_zone_id         = "0123456789abcdef0123456789abcdef"
    web_hostname               = "dev.stock-compare.example.invalid"
    api_hostname               = "api-dev.stock-compare.example.invalid"
    api_allowed_cors_origins   = ["https://dev.stock-compare.example.invalid"]
  }

  assert {
    condition     = aws_lambda_function.api[0].runtime == "nodejs26.x" && contains(aws_lambda_function.api[0].architectures, "arm64") && aws_apigatewayv2_stage.default[0].default_route_settings[0].throttling_rate_limit == 5
    error_message = "Dev API must run nodejs26.x on arm64 with HTTP API throttling enabled."
  }

  assert {
    condition     = aws_s3_bucket_public_access_block.web[0].block_public_acls == true && aws_s3_bucket_public_access_block.web[0].restrict_public_buckets == true && aws_cloudfront_origin_access_control.web[0].signing_protocol == "sigv4"
    error_message = "Dev web SPA must enforce private S3 Public Access Block and CloudFront OAC."
  }

  assert {
    condition     = cloudflare_dns_record.web_acm_validation[0].proxied == false && cloudflare_dns_record.api_acm_validation[0].proxied == false && cloudflare_dns_record.web[0].proxied == false && cloudflare_dns_record.api[0].proxied == false
    error_message = "ACM validation CNAMEs and CloudFront/API CNAMEs must stay DNS-only (proxied = false)."
  }

  assert {
    condition     = aws_ssm_parameter.deploy_targets["api_url"].name == "/erritum/repos/stock-compare/dev/deploy/api_url" && aws_ssm_parameter.deploy_targets["api_url"].value == "https://api-dev.stock-compare.example.invalid" && aws_ssm_parameter.deploy_targets["web_bucket"].name == "/erritum/repos/stock-compare/dev/deploy/web_bucket" && aws_ssm_parameter.deploy_targets["cloudfront_distribution_id"].name == "/erritum/repos/stock-compare/dev/deploy/cloudfront_distribution_id" && aws_ssm_parameter.deploy_targets["lambda_function_name"].name == "/erritum/repos/stock-compare/dev/deploy/lambda_function_name"
    error_message = "Opt-in publish_ssm_deploy_targets must publish all four deploy targets under /erritum/repos/stock-compare/dev/deploy/*."
  }
}

run "rejects_wildcard_cors_origin" {
  command = plan

  variables {
    enable_public_dev_api    = true
    api_allowed_cors_origins = ["*"]
  }

  expect_failures = [var.api_allowed_cors_origins]
}
