# ==============================================================================
# Opt-In SSM Parameter Store Deploy-Target Publication (#53 / ADR 0007)
# ==============================================================================
# Publishes non-secret runtime deploy targets under
# `/erritum/repos/<repo>/<env>/deploy/*` so GitHub Actions artifact deploys
# discover them dynamically after OIDC login instead of copying Terraform
# outputs manually into GitHub Environment variables.
#
# Requires the `ssm-deploy-targets` IAM profile (in landing-zone-aws
# `terraform/modules/workload-account-baseline`) on both the HCP apply role
# and the GitHub Actions OIDC deploy role before setting
# `var.publish_ssm_deploy_targets = true`.

locals {
  ssm_deploy_prefix = "/erritum/repos/${var.repo_name}/${var.environment}/deploy"

  ssm_deploy_targets = var.publish_ssm_deploy_targets ? merge(
    var.enable_public_dev_api ? {
      api_url = {
        name  = "${local.ssm_deploy_prefix}/api_url"
        value = local.enable_api_custom_domain ? "https://${var.api_hostname}" : aws_apigatewayv2_api.api[0].api_endpoint
        desc  = "Public HTTPS base URL for the Stock Compare ${var.environment} API."
      }
      lambda_function_name = {
        name  = "${local.ssm_deploy_prefix}/lambda_function_name"
        value = aws_lambda_function.api[0].function_name
        desc  = "Lambda function name for the Stock Compare ${var.environment} API."
      }
    } : {},
    var.enable_public_dev_web ? {
      web_bucket = {
        name  = "${local.ssm_deploy_prefix}/web_bucket"
        value = aws_s3_bucket.web[0].bucket
        desc  = "Private S3 bucket storing built Expo web SPA assets for ${var.environment}."
      }
      cloudfront_distribution_id = {
        name  = "${local.ssm_deploy_prefix}/cloudfront_distribution_id"
        value = aws_cloudfront_distribution.web[0].id
        desc  = "CloudFront distribution ID for ${var.environment} SPA cache invalidation."
      }
    } : {}
  ) : {}
}

resource "aws_ssm_parameter" "deploy_targets" {
  # checkov:skip=CKV2_AWS_34:Parameters store non-secret deploy routing targets (API URL, S3 bucket, CloudFront ID, Lambda name) — never credentials.
  for_each = local.ssm_deploy_targets

  name        = each.value.name
  description = each.value.desc
  type        = "String"
  value       = each.value.value
}
