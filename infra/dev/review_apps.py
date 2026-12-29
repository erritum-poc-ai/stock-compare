"""Read Container Apps management metadata only. Print check names, never responses."""
import os
import subprocess
import sys
from uuid import UUID

from review_vault import RG, IDENTITY, read


def review(subscription, tenant, query=read):
    base = f"/subscriptions/{UUID(subscription)}/resourceGroups/{RG}/providers"
    identity = f"{base}/Microsoft.ManagedIdentity/userAssignedIdentities/{IDENTITY}"

    def get(app, path=""):
        url = (f"https://management.azure.com{base}/Microsoft.App/containerApps/"
               f"ca-stock-compare-{app}-dev-aue{path}?api-version=2024-03-01")
        return query("rest", "--method", "get", "--url", url)

    api = get("api")
    web = get("web")
    auth = get("web", "/authConfigs/current")["properties"]
    validation = auth["globalValidation"]
    aad = auth["identityProviders"]["azureActiveDirectory"]
    registration = aad["registration"]
    client = str(UUID(registration["clientId"]))
    checks = {}
    for name, app, external in (("API", api, False), ("Web", web, True)):
        ingress = app["properties"]["configuration"]["ingress"]
        checks[name + " ingress scope"] = ingress["external"] is external
        checks[name + " HTTPS only"] = ingress["allowInsecure"] is False
        ids = {key.lower() for key in (app.get("identity") or {}).get("userAssignedIdentities", {})}
        checks[name + " expected user-assigned identities"] = ids == (set() if external else {identity.lower()})

    checks["Web sign-in required"] = (
        auth["platform"]["enabled"] is True and aad["enabled"] is True
        and validation["unauthenticatedClientAction"] == "RedirectToLoginPage"
        and validation["redirectToProvider"].lower() == "azureactivedirectory"
        and not validation.get("excludedPaths")
        and auth["httpSettings"]["requireHttps"] is True
    )
    checks["Web tenant and audience"] = (
        registration["openIdIssuer"].lower() == f"https://login.microsoftonline.com/{UUID(tenant)}/v2.0"
        and [item.lower() for item in aad["validation"]["allowedAudiences"]] == [client]
    )
    return checks


if __name__ == "__main__":
    try:
        results = review(os.environ["AZURE_SUBSCRIPTION_ID"], os.environ["AZURE_TENANT_ID"])
    except (OSError, ValueError, TypeError, KeyError, AttributeError, subprocess.SubprocessError):
        sys.exit("Review incomplete. Check Reader access, resource names and Azure response fields.")
    for name, passed in results.items():
        print(name, "PASS" if passed else "FAIL")
    sys.exit(0 if all(results.values()) else 2)
