locals {
  location            = "australiaeast"
  resource_group_name = "rg-stock-compare-dev-aue"

  required_tags = {
    owner               = "@erritum-poc-ai/platform"
    environment         = "dev"
    cost-centre         = "cc-stock-compare"
    data-classification = "public"
    org                 = "erritum-poc-ai"
    repo                = "stock-compare"
    managed-by          = "terraform"
  }
}
