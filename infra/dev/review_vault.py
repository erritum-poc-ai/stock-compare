"""Read-only Azure management checks. Never query the vault data plane."""
import json
import subprocess
import sys
from uuid import UUID

RG = "rg-stock-compare-dev-aue"
VAULT = "kv-stock-cmp2-dev-aue"
IDENTITY = "id-stock-compare-dev-aue"
SECRETS_USER = "4633458b-17de-408a-b874-0445c86b69e6"


def read(*args):
    result = subprocess.run(
        ["az", *args, "--only-show-errors", "--output", "json"],
        capture_output=True, check=True, timeout=90,
    )
    return json.loads(result.stdout)


def review(query=read):
    vault = query("keyvault", "show", "-g", RG, "-n", VAULT, "--query",
                  "{id:id,rbac:properties.enableRbacAuthorization,"
                  "purge:properties.enablePurgeProtection,soft:properties.enableSoftDelete,"
                  "retention:properties.softDeleteRetentionInDays,"
                  "network:properties.publicNetworkAccess,acl:properties.networkAcls.defaultAction}")
    scope = vault["id"]
    if not scope.lower().endswith(f"/resourcegroups/{RG}/providers/microsoft.keyvault/vaults/{VAULT}"):
        raise ValueError("Unexpected vault")
    principal = UUID(query("identity", "show", "-g", RG, "-n", IDENTITY, "--query", "principalId"))
    # Evaluate inherited access at the specific secret as well as the parent vault.
    # These calls access Microsoft.Authorization metadata only.
    def roles(target):
        return query("role", "assignment", "list", "--scope", target,
                     "--include-inherited", "--fill-principal-name", "false",
                     "--fill-role-definition-name", "false", "--query",
                     "[].{principal:principalId,role:roleDefinitionId,scope:scope}")

    def expected(row):
        return (UUID(row["principal"]) == principal
                and row["role"].lower().endswith("/" + SECRETS_USER)
                and row["scope"].lower() == scope.lower())

    at_vault = roles(scope)
    at_secret = roles(scope + "/secrets/TIINGO-API-TOKEN")
    counts = {}
    for level, rows in (("vault", at_vault), ("secret", at_secret)):
        counts[level + "_expected_grants"] = sum(expected(row) for row in rows)
        counts[level + "_extra_app_grants"] = sum(
            UUID(row["principal"]) == principal and not expected(row) for row in rows)
        counts[level + "_other_grants_to_review"] = sum(
            UUID(row["principal"]) != principal for row in rows)
    protected = (vault["rbac"] is True and vault["purge"] is True
                 and vault["soft"] is True and vault["retention"] >= 7)
    result = dict(counts, recovery_and_rbac=protected,
                  public_access=vault.get("network") or "unknown",
                  firewall_default=vault.get("acl") or "unknown")
    matches = protected and all(counts[level + "_expected_grants"] == 1
                                and counts[level + "_extra_app_grants"] == 0
                                for level in ("vault", "secret"))
    return result, matches


if __name__ == "__main__":
    try:
        report, matches = review()
    except (OSError, ValueError, TypeError, KeyError, AttributeError, subprocess.SubprocessError):
        sys.exit("Review incomplete. Check Azure CLI, active subscription, read access and response schema.")
    print(json.dumps(report, indent=2))
    print("Review other principals, group memberships and eligible roles privately.")
    sys.exit(0 if matches else 2)
