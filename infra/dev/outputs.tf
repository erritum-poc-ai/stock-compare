output "web_fqdn" {
  description = "Default HTTPS FQDN of the dev web Container App (protected by Microsoft Entra ID sign-in)."
  value       = azapi_resource.app["web"].output.properties.configuration.ingress.fqdn
}

output "app_identity_principal_id" {
  description = "Principal ID of the user-assigned Managed Identity for out-of-band Key Vault RBAC."
  value       = azurerm_user_assigned_identity.app.principal_id
}

output "key_vault_uri" {
  description = "URI of the RBAC Key Vault holding TIINGO-API-TOKEN."
  value       = azurerm_key_vault.dev.vault_uri
}
