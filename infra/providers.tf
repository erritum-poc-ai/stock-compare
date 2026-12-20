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
