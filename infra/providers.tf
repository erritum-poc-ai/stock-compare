# Authentication is supplied dynamically by HCP Terraform OIDC workload identity:
#   - TFC_AWS_PROVIDER_AUTH  = "true"
#   - TFC_AWS_PLAN_ROLE_ARN  = read-only plan role inside erritum-stock-compare-dev
#   - TFC_AWS_APPLY_ROLE_ARN = least-privilege apply role inside erritum-stock-compare-dev
#   - AWS_REGION             = "ap-southeast-2"
# Never configure static access keys or profiles here.

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      org                 = "erritum-poc-ai"
      repo                = var.repo_name
      owner               = var.owner
      environment         = var.environment
      cost-centre         = var.cost_centre
      managed-by          = "terraform"
      data-classification = var.data_classification
    }
  }
}

# CloudFront is a global service whose ACM certificates must be created in us-east-1.
# Regional resources (S3, Lambda, API Gateway, CloudWatch) MUST stay in var.aws_region (ap-southeast-2).
provider "aws" {
  alias  = "cloudfront_acm"
  region = "us-east-1"

  default_tags {
    tags = {
      org                 = "erritum-poc-ai"
      repo                = var.repo_name
      owner               = var.owner
      environment         = var.environment
      cost-centre         = var.cost_centre
      managed-by          = "terraform"
      data-classification = var.data_classification
    }
  }
}

# Cloudflare DNS authentication is supplied via sensitive HCP workspace env var
# `CLOUDFLARE_API_TOKEN` scoped strictly to DNS Edit on the target zone.
provider "cloudflare" {}
