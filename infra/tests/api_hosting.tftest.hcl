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

mock_provider "archive" {
  override_during = plan

  mock_data "archive_file" {
    defaults = {
      output_path         = ".terraform/mock.zip"
      output_base64sha256 = "mockhash=="
    }
  }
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
    condition     = length(aws_lambda_function.api) == 0 && length(aws_apigatewayv2_api.api) == 0 && length(aws_cloudwatch_metric_alarm.api_lambda_errors) == 0
    error_message = "Slice 4B must create zero billable API resources when enable_public_dev_api is false."
  }
}

run "enabled_public_dev_api_uses_nodejs26_arm64_throttled_http_api_and_alarms" {
  command = plan

  variables {
    enable_public_dev_api    = true
    api_allowed_cors_origins = ["https://stock-compare-dev.amplifyapp.com"]
  }

  assert {
    condition     = aws_lambda_function.api[0].runtime == "nodejs26.x" && contains(aws_lambda_function.api[0].architectures, "arm64") && aws_lambda_function.api[0].handler == "lambda.handler"
    error_message = "Dev API Lambda must run nodejs26.x on arm64 with lambda.handler."
  }

  assert {
    condition     = aws_apigatewayv2_api.api[0].protocol_type == "HTTP" && aws_apigatewayv2_stage.default[0].default_route_settings[0].throttling_rate_limit == 5 && aws_apigatewayv2_stage.default[0].default_route_settings[0].throttling_burst_limit == 10
    error_message = "Public dev HTTP API must enforce rate and burst throttling."
  }

  assert {
    condition     = aws_cloudwatch_log_group.api_lambda[0].retention_in_days == 14 && length(aws_cloudwatch_metric_alarm.api_lambda_errors) == 1 && length(aws_cloudwatch_metric_alarm.api_5xx) == 1
    error_message = "Public dev API must configure 14-day log retention and both Lambda error and HTTP 5xx alarms."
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
