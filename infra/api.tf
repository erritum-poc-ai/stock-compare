# ==============================================================================
# Slice 4B (Opt-In): Public Synthetic-Only Dev API
# ==============================================================================
# Provisions an on-demand Lambda Event Function (nodejs26.x, arm64) behind
# Amazon API Gateway HTTP API with stage throttling, 14-day CloudWatch log
# retention, and basic error/5xx alarms. Defaults to zero resources
# (`var.enable_public_dev_api = false`) until the scoped apply IAM policy is
# reviewed and attached in `erritum-lz-baseline-stock-compare-dev`.

locals {
  api_name = "erritum-${var.repo_name}-${var.environment}-api"
}

# Inline bootstrap zip so remote HCP Terraform runs never depend on an
# uncommitted dist/lambda.mjs; real code updates are pushed by the manual
# GitHub Actions OIDC deploy workflow (.github/workflows/deploy-dev.yml).
data "archive_file" "api_lambda" {
  count = var.enable_public_dev_api ? 1 : 0

  type             = "zip"
  output_file_mode = "0644"
  output_path      = "${path.module}/.terraform/${local.api_name}-bootstrap.zip"

  source {
    content  = "export const handler = async () => ({ statusCode: 503, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status: 'awaiting_initial_deploy' }) });\n"
    filename = "lambda.mjs"
  }
}

data "aws_iam_policy_document" "api_lambda_assume" {
  count = var.enable_public_dev_api ? 1 : 0

  statement {
    sid     = "AllowLambdaServiceAssumeRole"
    effect  = "Allow"
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "api_lambda" {
  count = var.enable_public_dev_api ? 1 : 0

  name               = "${local.api_name}-lambda"
  path               = "/erritum/${var.repo_name}/"
  description        = "Least-privilege execution role for ${local.api_name} (CloudWatch Logs only)."
  assume_role_policy = data.aws_iam_policy_document.api_lambda_assume[0].json
}

resource "aws_iam_role_policy_attachment" "api_lambda_basic_logs" {
  count = var.enable_public_dev_api ? 1 : 0

  role       = aws_iam_role.api_lambda[0].name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_cloudwatch_log_group" "api_lambda" {
  count = var.enable_public_dev_api ? 1 : 0

  name              = "/aws/lambda/${local.api_name}"
  retention_in_days = var.api_log_retention_days
}

resource "aws_cloudwatch_log_group" "api_gateway" {
  count = var.enable_public_dev_api ? 1 : 0

  name              = "/aws/apigateway/${local.api_name}"
  retention_in_days = var.api_log_retention_days
}

resource "aws_lambda_function" "api" {
  count = var.enable_public_dev_api ? 1 : 0

  function_name                  = local.api_name
  description                    = "Stock Compare public dev API (hard-wired synthetic fixtures; no external market-data calls)."
  role                           = aws_iam_role.api_lambda[0].arn
  runtime                        = "nodejs26.x"
  architectures                  = ["arm64"]
  handler                        = "lambda.handler"
  filename                       = data.archive_file.api_lambda[0].output_path
  source_code_hash               = data.archive_file.api_lambda[0].output_base64sha256
  memory_size                    = 256
  timeout                        = 15
  reserved_concurrent_executions = var.api_reserved_concurrency

  environment {
    variables = {
      CORS_ALLOWED_ORIGINS = join(",", var.api_allowed_cors_origins)
      NODE_ENV             = "production"
    }
  }

  depends_on = [
    aws_cloudwatch_log_group.api_lambda,
    aws_iam_role_policy_attachment.api_lambda_basic_logs,
  ]

  lifecycle {
    ignore_changes = [filename, source_code_hash]
  }
}

resource "aws_apigatewayv2_api" "api" {
  count = var.enable_public_dev_api ? 1 : 0

  name          = local.api_name
  protocol_type = "HTTP"
  description   = "Public throttled HTTP API for Stock Compare synthetic dev pilot."

  cors_configuration {
    allow_origins  = var.api_allowed_cors_origins
    allow_methods  = ["GET", "POST", "OPTIONS"]
    allow_headers  = ["content-type"]
    expose_headers = ["x-request-id", "retry-after"]
    max_age        = 600
  }
}

resource "aws_apigatewayv2_integration" "api" {
  count = var.enable_public_dev_api ? 1 : 0

  api_id                 = aws_apigatewayv2_api.api[0].id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_function.api[0].invoke_arn
  payload_format_version = "2.0"
  timeout_milliseconds   = 15000
}

resource "aws_apigatewayv2_route" "healthz" {
  count = var.enable_public_dev_api ? 1 : 0

  api_id    = aws_apigatewayv2_api.api[0].id
  route_key = "GET /healthz"
  target    = "integrations/${aws_apigatewayv2_integration.api[0].id}"
}

resource "aws_apigatewayv2_route" "v1_proxy" {
  count = var.enable_public_dev_api ? 1 : 0

  api_id    = aws_apigatewayv2_api.api[0].id
  route_key = "ANY /v1/{proxy+}"
  target    = "integrations/${aws_apigatewayv2_integration.api[0].id}"
}

resource "aws_apigatewayv2_stage" "default" {
  count = var.enable_public_dev_api ? 1 : 0

  api_id      = aws_apigatewayv2_api.api[0].id
  name        = "$default"
  auto_deploy = true

  default_route_settings {
    throttling_rate_limit  = var.api_throttling_rate_limit
    throttling_burst_limit = var.api_throttling_burst_limit
  }

  access_log_settings {
    destination_arn = aws_cloudwatch_log_group.api_gateway[0].arn
    format = jsonencode({
      requestId      = "$context.requestId"
      httpMethod     = "$context.httpMethod"
      routeKey       = "$context.routeKey"
      status         = "$context.status"
      responseLength = "$context.responseLength"
      integrationMs  = "$context.integrationLatency"
    })
  }
}

resource "aws_lambda_permission" "apigw_invoke" {
  count = var.enable_public_dev_api ? 1 : 0

  statement_id  = "AllowExecutionFromAPIGatewayHTTP"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.api[0].function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.api[0].execution_arn}/*/*"
}

resource "aws_cloudwatch_metric_alarm" "api_lambda_errors" {
  count = var.enable_public_dev_api ? 1 : 0

  alarm_name          = "${local.api_name}-lambda-errors"
  alarm_description   = "Alert when ${local.api_name} Lambda records invocation errors."
  comparison_operator = "GreaterThanOrEqualToThreshold"
  evaluation_periods  = 1
  metric_name         = "Errors"
  namespace           = "AWS/Lambda"
  period              = 300
  statistic           = "Sum"
  threshold           = 5
  treat_missing_data  = "notBreaching"

  dimensions = {
    FunctionName = aws_lambda_function.api[0].function_name
  }
}

resource "aws_cloudwatch_metric_alarm" "api_5xx" {
  count = var.enable_public_dev_api ? 1 : 0

  alarm_name          = "${local.api_name}-http-5xx"
  alarm_description   = "Alert when ${local.api_name} HTTP API returns 5xx responses."
  comparison_operator = "GreaterThanOrEqualToThreshold"
  evaluation_periods  = 1
  metric_name         = "5xx"
  namespace           = "AWS/ApiGateway"
  period              = 300
  statistic           = "Sum"
  threshold           = 5
  treat_missing_data  = "notBreaching"

  dimensions = {
    ApiId = aws_apigatewayv2_api.api[0].id
  }
}
