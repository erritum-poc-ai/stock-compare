output "api_fqdn" {
  description = "Default HTTPS FQDN of the dev API Container App."
  value       = azurerm_container_app.api.ingress[0].fqdn
}

output "web_fqdn" {
  description = "Default HTTPS FQDN of the dev web Container App."
  value       = azurerm_container_app.web.ingress[0].fqdn
}

output "app_identity_principal_id" {
  description = "Principal ID of the user-assigned Managed Identity for future Key Vault RBAC."
  value       = azurerm_user_assigned_identity.app.principal_id
}
