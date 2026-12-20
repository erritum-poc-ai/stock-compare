output "resolved_landing_zone_context" {
  description = "Landing-zone metadata resolved from account-local SSM Parameter Store."
  value = {
    account_id      = data.aws_ssm_parameter.account_id.value
    deploy_role_arn = data.aws_ssm_parameter.deploy_role_arn.value
    plan_role_arn   = data.aws_ssm_parameter.plan_role_arn.value
    primary_region  = data.aws_ssm_parameter.primary_region.value
    shared_vpc_id   = data.aws_ssm_parameter.shared_vpc_id.value
  }
  sensitive = true
}

output "resolved_primary_region" {
  description = "Selected AWS Region verified from account-local SSM Parameter Store."
  value       = nonsensitive(data.aws_ssm_parameter.primary_region.value)
}

output "resolved_shared_vpc_id" {
  description = "Shared VPC ID published in account-local SSM ('none' in Phase 1)."
  value       = nonsensitive(data.aws_ssm_parameter.shared_vpc_id.value)
}

output "api_endpoint" {
  description = "Public dev HTTP API base URL (null when enable_public_dev_api is false)."
  value       = var.enable_public_dev_api ? aws_apigatewayv2_api.api[0].api_endpoint : null
}

output "api_lambda_function_name" {
  description = "Lambda function name for the synthetic dev API (null when enable_public_dev_api is false)."
  value       = var.enable_public_dev_api ? aws_lambda_function.api[0].function_name : null
}

output "web_bucket_name" {
  description = "Private S3 bucket name storing the built Expo web SPA (null when enable_public_dev_web is false)."
  value       = var.enable_public_dev_web ? aws_s3_bucket.web[0].bucket : null
}

output "web_cloudfront_domain_name" {
  description = "CloudFront distribution domain name for the Expo web SPA (null when enable_public_dev_web is false)."
  value       = var.enable_public_dev_web ? aws_cloudfront_distribution.web[0].domain_name : null
}

output "web_cloudfront_distribution_id" {
  description = "CloudFront distribution ID for cache invalidation during artifact deploys (null when enable_public_dev_web is false)."
  value       = var.enable_public_dev_web ? aws_cloudfront_distribution.web[0].id : null
}

output "web_url" {
  description = "Public HTTPS URL for the Stock Compare dev web SPA (custom Cloudflare domain if configured, else CloudFront domain)."
  value       = local.enable_web_custom_domain ? "https://${var.web_hostname}" : (var.enable_public_dev_web ? "https://${aws_cloudfront_distribution.web[0].domain_name}" : null)
}

output "api_custom_url" {
  description = "Custom Cloudflare HTTPS URL for the Stock Compare dev API (null unless cloudflare_zone_id and api_hostname are set)."
  value       = local.enable_api_custom_domain ? "https://${var.api_hostname}" : null
}
