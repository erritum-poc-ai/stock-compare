"""Check Azure Monitor routing without reading log contents or workspace keys."""
import os
import subprocess
import sys
from uuid import UUID

from review_vault import RG, read


def review(subscription, query=read):
    scope = f"/subscriptions/{UUID(subscription)}/resourceGroups"
    resource = (f"{scope}/{RG}/providers/Microsoft.App/managedEnvironments/"
                "cae-stock-compare-dev-aue")
    target = (f"{scope}/rg-lz-pilot-management-aue/providers/"
              "Microsoft.OperationalInsights/workspaces/log-lz-pilot-aue")
    url = f"https://management.azure.com{resource}"
    env = query("rest", "--method", "get", "--url", url + "?api-version=2024-03-01")
    response = query("rest", "--method", "get", "--url",
                     url + "/providers/Microsoft.Insights/diagnosticSettings"
                     "?api-version=2021-05-01-preview")
    if response.get("nextLink"):
        raise ValueError("Incomplete settings response")
    settings = [item["properties"] for item in response["value"]]
    matched = [s for s in settings if
               (s.get("workspaceId") or "").rstrip("/").lower() == target.lower()]
    logs = [entry for setting in matched for entry in setting.get("logs", [])
            if entry["enabled"] is True]
    checks = {"Workload workspace selected": bool(matched)}
    for category in ("ContainerAppConsoleLogs", "ContainerAppSystemLogs"):
        checks[category] = any(entry.get("category") == category or
                               entry.get("categoryGroup") == "allLogs" for entry in logs)
    current = env["properties"]["appLogsConfiguration"]["destination"]
    return current, checks


if __name__ == "__main__":
    try:
        mode, results = review(os.environ["AZURE_SUBSCRIPTION_ID"])
    except (OSError, ValueError, TypeError, KeyError, AttributeError, subprocess.SubprocessError):
        sys.exit("Incomplete review. Check environment, diagnostic settings and Reader access.")
    print("Environment routing:", "Azure Monitor" if mode == "azure-monitor" else "not Azure Monitor")
    for name, passed in results.items():
        print(name, "PASS" if passed else "FAIL")
    if not all(results.values()):
        sys.exit("Workload log destination not verified. Hold migration.")
    print("Diagnostic configuration verified. Ingestion requires separate verification.")
