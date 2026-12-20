# ==============================================================================
# Slice 4B (Opt-In): ACM Certificates & Cloudflare DNS Records
# ==============================================================================
# All ACM DNS-validation CNAMEs and CloudFront CNAMEs are strictly DNS-only
# (`proxied = false`) so AWS ACM certificate issuance/renewal and CloudFront
# TLS work reliably without double-proxy issues.

locals {
  enable_api_custom_domain = var.enable_public_dev_api && nonsensitive(var.cloudflare_zone_id != null) && var.api_hostname != null
}

# --- Web custom domain (CloudFront requires ACM certificate in us-east-1) ---
resource "aws_acm_certificate" "web" {
  count    = local.enable_web_custom_domain ? 1 : 0
  provider = aws.cloudfront_acm

  domain_name       = var.web_hostname
  validation_method = "DNS"

  lifecycle {
    create_before_destroy = true
  }
}

resource "cloudflare_dns_record" "web_acm_validation" {
  count = local.enable_web_custom_domain ? 1 : 0

  zone_id = var.cloudflare_zone_id
  name    = trimsuffix(tolist(aws_acm_certificate.web[0].domain_validation_options)[0].resource_record_name, ".")
  type    = tolist(aws_acm_certificate.web[0].domain_validation_options)[0].resource_record_type
  content = trimsuffix(tolist(aws_acm_certificate.web[0].domain_validation_options)[0].resource_record_value, ".")
  ttl     = 300
  proxied = false
  comment = "ACM DNS validation for Stock Compare ${var.environment} web CloudFront certificate"
}

resource "aws_acm_certificate_validation" "web" {
  count    = local.enable_web_custom_domain ? 1 : 0
  provider = aws.cloudfront_acm

  certificate_arn         = aws_acm_certificate.web[0].arn
  validation_record_fqdns = [cloudflare_dns_record.web_acm_validation[0].name]
}

resource "cloudflare_dns_record" "web" {
  count = local.enable_web_custom_domain ? 1 : 0

  zone_id = var.cloudflare_zone_id
  name    = var.web_hostname
  type    = "CNAME"
  content = aws_cloudfront_distribution.web[0].domain_name
  ttl     = 300
  proxied = false
  comment = "Stock Compare ${var.environment} web SPA CloudFront distribution"
}

# --- API custom domain (Regional ACM certificate in ap-southeast-2) ---
resource "aws_acm_certificate" "api" {
  count = local.enable_api_custom_domain ? 1 : 0

  domain_name       = var.api_hostname
  validation_method = "DNS"

  lifecycle {
    create_before_destroy = true
  }
}

resource "cloudflare_dns_record" "api_acm_validation" {
  count = local.enable_api_custom_domain ? 1 : 0

  zone_id = var.cloudflare_zone_id
  name    = trimsuffix(tolist(aws_acm_certificate.api[0].domain_validation_options)[0].resource_record_name, ".")
  type    = tolist(aws_acm_certificate.api[0].domain_validation_options)[0].resource_record_type
  content = trimsuffix(tolist(aws_acm_certificate.api[0].domain_validation_options)[0].resource_record_value, ".")
  ttl     = 300
  proxied = false
  comment = "ACM DNS validation for Stock Compare ${var.environment} Regional API certificate"
}

resource "aws_acm_certificate_validation" "api" {
  count = local.enable_api_custom_domain ? 1 : 0

  certificate_arn         = aws_acm_certificate.api[0].arn
  validation_record_fqdns = [cloudflare_dns_record.api_acm_validation[0].name]
}

resource "aws_apigatewayv2_domain_name" "api" {
  count = local.enable_api_custom_domain ? 1 : 0

  domain_name = var.api_hostname

  domain_name_configuration {
    certificate_arn = aws_acm_certificate_validation.api[0].certificate_arn
    endpoint_type   = "REGIONAL"
    security_policy = "TLS_1_2"
  }
}

resource "aws_apigatewayv2_api_mapping" "api" {
  count = local.enable_api_custom_domain ? 1 : 0

  api_id      = aws_apigatewayv2_api.api[0].id
  domain_name = aws_apigatewayv2_domain_name.api[0].id
  stage       = aws_apigatewayv2_stage.default[0].id
}

resource "cloudflare_dns_record" "api" {
  count = local.enable_api_custom_domain ? 1 : 0

  zone_id = var.cloudflare_zone_id
  name    = var.api_hostname
  type    = "CNAME"
  content = aws_apigatewayv2_domain_name.api[0].domain_name_configuration[0].target_domain_name
  ttl     = 300
  proxied = false
  comment = "Stock Compare ${var.environment} Regional HTTP API custom domain"
}
