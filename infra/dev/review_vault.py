"""Read-only Azure management checks. Never query the vault data plane."""
from collections import Counter
from fnmatch import fnmatchcase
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


def firewall(vault):
    # Key Vault permits public requests by default when no network ACL is set.
    public = vault["network"] or "Enabled (Azure default)"
    acl = vault["acl"]
    default = (acl or {}).get("defaultAction")
    if default is None:
        if acl is not None:
            raise ValueError("Incomplete network ACL")
        default = "Allow (no network ACL)"
    if public not in ("Enabled", "Enabled (Azure default)", "Disabled", "SecuredByPerimeter"):
        raise ValueError("Unexpected public access mode")
    if default not in ("Allow", "Allow (no network ACL)", "Deny"):
        raise ValueError("Unexpected firewall action")
    return dict(public_access=public, firewall_default=default,
                public_allow=public.startswith("Enabled") and default.startswith("Allow"))


# Match selected sensitive operations against each permission block independently.
# Conditions, deny assignments and group membership need a separate effective-access review.
OPERATIONS = {
    "read secret": ("dataActions", "Microsoft.KeyVault/vaults/secrets/getSecret/action"),
    "write secret": ("dataActions", "Microsoft.KeyVault/vaults/secrets/setSecret/action"),
    "delete secret": ("dataActions", "Microsoft.KeyVault/vaults/secrets/delete"),
    "change vault": ("actions", "Microsoft.KeyVault/vaults/write"),
    "assign roles": ("actions", "Microsoft.Authorization/roleAssignments/write"),
}


def capabilities(role):
    if not role.get("permissions"):
        return "unresolved"

    def permits(block, field, operation):
        def matches(key):
            return any(fnmatchcase(operation.lower(), pattern.lower())
                       for pattern in block.get(key) or [])

        return matches(field) and not matches("not" + field[0].upper() + field[1:])

    return ", ".join(label for label, (field, operation) in OPERATIONS.items()
                     if any(permits(block, field, operation) for block in role["permissions"])) or "none tested"


def summarize(rows, principal, scope, definitions):
    other = {row["id"].lower(): row for row in rows if UUID(row["principal"]) != principal}
    groups = Counter()
    for row in other.values():
        target = row["scope"].lower()
        if target == scope.lower():
            level = "vault"
        elif target == scope.lower() + "/secrets/tiingo-api-token":
            level = "secret"
        elif target == scope.lower().split("/providers/")[0]:
            level = "resource group"
        elif target == "/".join(scope.lower().split("/")[:3]):
            level = "subscription"
        else:
            level = "other ancestor"
        role = definitions.get(row["role"].split("/")[-1].lower(), {})
        name = role["roleName"] if role.get("roleType") == "BuiltInRole" else "custom or unresolved"
        kind = row.get("kind")
        if kind not in ("User", "Group", "ServicePrincipal", "ForeignGroup", "Device"):
            kind = "unknown"
        groups[(level, kind, name, capabilities(role), bool(row.get("condition")))] += 1
    return dict(unique_other_grants=len(other),
                other_principals=len({UUID(row["principal"]) for row in other.values()}),
                role_review=[dict(scope=level, principal_type=kind, role=name,
                                  potential=rights, conditional=conditional, count=count)
                             for (level, kind, name, rights, conditional), count in sorted(groups.items())])


def review(query=read):
    vault = query("keyvault", "show", "-g", RG, "-n", VAULT, "--query",
                  "{id:id,rbac:properties.enableRbacAuthorization,"
                  "purge:properties.enablePurgeProtection,soft:properties.enableSoftDelete,"
                  "retention:properties.softDeleteRetentionInDays,"
                  "network:properties.publicNetworkAccess,acl:properties.networkAcls}")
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
                     "[].{id:id,principal:principalId,kind:principalType,condition:condition,"
                     "role:roleDefinitionId,scope:scope}")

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
    definitions = query("role", "definition", "list", "--scope", scope,
                        "--query", "[].{name:name,roleType:roleType,roleName:roleName,permissions:permissions}")
    roles_by_id = {role["name"].lower(): role for role in definitions}
    result = dict(counts, recovery_and_rbac=protected, **firewall(vault),
                  **summarize(at_vault + at_secret, principal, scope, roles_by_id))
    matches = protected and all(counts[level + "_expected_grants"] == 1
                                and counts[level + "_extra_app_grants"] == 0
                                for level in ("vault", "secret"))
    return result, matches


if __name__ == "__main__":
    try:
        report, matches = review()
    except (OSError, ValueError, TypeError, KeyError, AttributeError, subprocess.SubprocessError):
        sys.exit("Review incomplete. Check Azure CLI, active subscription, read access and response schema.")
    groups = report.pop("role_review")
    print(json.dumps(report, indent=2))
    for group in groups:
        print("Grant group", json.dumps(group))
    if report["public_allow"]:
        print("Dev risk: public vault access from all networks. Authentication and RBAC still apply.")
    print("Review other principals, group memberships and eligible roles privately.")
    sys.exit(0 if matches else 2)
