mock_provider "azurerm" {}

variables {
  # Synthetic IDs used only by the mock provider.
  subscription_id = "00000000-0000-0000-0000-000000000001"
  tenant_id       = "00000000-0000-0000-0000-000000000002"
}

run "dev_pilot_scope" {
  command = plan

  assert {
    condition     = local.location == "australiaeast" && local.resource_group_name == "rg-stock-compare-dev-aue"
    error_message = "The root must target the dedicated dev pilot resource group in Australia East."
  }

  assert {
    condition = local.required_tags == {
      owner               = "@erritum-poc-ai/platform"
      environment         = "dev"
      cost-centre         = "cc-stock-compare"
      data-classification = "public"
      org                 = "erritum-poc-ai"
      repo                = "stock-compare"
      managed-by          = "terraform"
    }
    error_message = "The dev pilot tags must match the registry and landing-zone ADR-0006."
  }
}

run "reject_placeholder_subscription" {
  command = plan

  variables {
    subscription_id = "REPLACE_ME_SUBSCRIPTION_ID"
  }

  expect_failures = [var.subscription_id]
}

run "reject_placeholder_tenant" {
  command = plan

  variables {
    tenant_id = "REPLACE_ME_TENANT_ID"
  }

  expect_failures = [var.tenant_id]
}
