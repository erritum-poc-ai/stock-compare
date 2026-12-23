# Microsoft sign-in in front of the web app, which is the only public entry point.
# Who may sign in is controlled on the Entra app (assignment required), managed
# outside this root. No client secret is used (ID-token flow).
#
# The setting was first enabled with the Azure CLI, before the web app could reach
# the API, so this updates the existing object. A rebuild from scratch needs that
# step again.
resource "azapi_update_resource" "web_auth" {
  type        = "Microsoft.App/containerApps/authConfigs@2024-03-01"
  resource_id = "${azurerm_container_app.web.id}/authConfigs/current"

  body = {
    properties = {
      platform = { enabled = true }
      globalValidation = {
        unauthenticatedClientAction = "RedirectToLoginPage"
        redirectToProvider          = "azureactivedirectory"
      }
      identityProviders = {
        azureActiveDirectory = {
          enabled = true
          registration = {
            clientId     = var.auth_client_id
            openIdIssuer = "https://login.microsoftonline.com/${var.tenant_id}/v2.0"
          }
          validation = { allowedAudiences = [var.auth_client_id] }
        }
      }
      # The sign-in layer rejects browser POSTs whose Origin or Referer is not
      # listed here, including the app's own comparison requests.
      login = {
        allowedExternalRedirectUrls = ["https://ca-stock-compare-web-dev-aue.${azurerm_container_app_environment.dev.default_domain}"]
      }
      httpSettings = { requireHttps = true }
    }
  }
}
