# ==============================================================================
# Slice 4B (Opt-In): 100% Terraform Static Web SPA (Private S3 + CloudFront OAC)
# ==============================================================================
# Provisions a private S3 bucket (all 4 Public Access Block flags enforced)
# fronted by CloudFront with Origin Access Control (OAC), HTTPS redirect, and
# SPA fallback to /index.html. No Lambda@Edge is used.

locals {
  web_bucket_name          = "erritum-${var.repo_name}-${var.environment}-web-${data.aws_caller_identity.current.account_id}"
  enable_web_custom_domain = var.enable_public_dev_web && nonsensitive(var.cloudflare_zone_id != null) && var.web_hostname != null
}

resource "aws_s3_bucket" "web" {
  count = var.enable_public_dev_web ? 1 : 0

  bucket = local.web_bucket_name
}

resource "aws_s3_bucket_public_access_block" "web" {
  count = var.enable_public_dev_web ? 1 : 0

  bucket                  = aws_s3_bucket.web[0].id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_versioning" "web" {
  count = var.enable_public_dev_web ? 1 : 0

  bucket = aws_s3_bucket.web[0].id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "web" {
  count = var.enable_public_dev_web ? 1 : 0

  bucket = aws_s3_bucket.web[0].id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_cloudfront_origin_access_control" "web" {
  count = var.enable_public_dev_web ? 1 : 0

  name                              = "erritum-${var.repo_name}-${var.environment}-web-oac"
  description                       = "OAC restricting S3 web bucket reads strictly to the Stock Compare CloudFront distribution."
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

resource "aws_cloudfront_distribution" "web" {
  count = var.enable_public_dev_web ? 1 : 0

  enabled             = true
  is_ipv6_enabled     = true
  comment             = "Stock Compare ${var.environment} static Expo web SPA"
  default_root_object = "index.html"
  price_class         = "PriceClass_200"
  aliases             = local.enable_web_custom_domain ? [var.web_hostname] : []

  origin {
    domain_name              = aws_s3_bucket.web[0].bucket_regional_domain_name
    origin_id                = "s3-web-origin"
    origin_access_control_id = aws_cloudfront_origin_access_control.web[0].id
  }

  default_cache_behavior {
    target_origin_id       = "s3-web-origin"
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD", "OPTIONS"]
    cached_methods         = ["GET", "HEAD"]
    compress               = true
    # AWS Managed CachingOptimized policy
    cache_policy_id = "658327ea-f89d-4fab-a63d-7e88639e58f6"
  }

  custom_error_response {
    error_code            = 403
    response_code         = 200
    response_page_path    = "/index.html"
    error_caching_min_ttl = 60
  }

  custom_error_response {
    error_code            = 404
    response_code         = 200
    response_page_path    = "/index.html"
    error_caching_min_ttl = 60
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    cloudfront_default_certificate = !local.enable_web_custom_domain
    acm_certificate_arn            = local.enable_web_custom_domain ? aws_acm_certificate_validation.web[0].certificate_arn : null
    ssl_support_method             = local.enable_web_custom_domain ? "sni-only" : null
    minimum_protocol_version       = local.enable_web_custom_domain ? "TLSv1.2_2021" : "TLSv1"
  }
}

data "aws_iam_policy_document" "web_bucket_policy" {
  count = var.enable_public_dev_web ? 1 : 0

  statement {
    sid     = "DenyInsecureTransport"
    effect  = "Deny"
    actions = ["s3:*"]
    principals {
      type        = "*"
      identifiers = ["*"]
    }
    resources = [aws_s3_bucket.web[0].arn, "${aws_s3_bucket.web[0].arn}/*"]
    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }

  statement {
    sid     = "AllowCloudFrontOACReadOnly"
    effect  = "Allow"
    actions = ["s3:GetObject"]
    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }
    resources = ["${aws_s3_bucket.web[0].arn}/*"]
    condition {
      test     = "StringEquals"
      variable = "aws:SourceArn"
      values   = [aws_cloudfront_distribution.web[0].arn]
    }
  }
}

resource "aws_s3_bucket_policy" "web" {
  count = var.enable_public_dev_web ? 1 : 0

  bucket     = aws_s3_bucket.web[0].id
  policy     = data.aws_iam_policy_document.web_bucket_policy[0].json
  depends_on = [aws_s3_bucket_public_access_block.web]
}
