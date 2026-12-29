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
    if mode != "azure-monitor":
        sys.exit("Environment is not routing to Azure Monitor.")
    if os.environ.get("VERIFY_INGESTION") != "true":
        print("Diagnostic configuration verified. Ingestion was not requested.")
        sys.exit(0)
    from review_ingestion import delivery, STREAMS

    try:
        exact, counts = delivery(os.environ["AZURE_SUBSCRIPTION_ID"])
    except (OSError, TypeError, KeyError, AttributeError, subprocess.SubprocessError):
        sys.exit("Ingestion check incomplete. Check Azure Logs access and schema.")
    except ValueError as exc:
        # Only emit known diagnostic categories, never arbitrary response data.
        if str(exc) in {"Resource-context log query denied", "Log tables unavailable or inaccessible",
                        "Azure Logs request failed", "Incomplete Azure Logs response"}:
            sys.exit(str(exc))
        sys.exit("Invalid ingestion evidence.")
    for stream in STREAMS:
        count, latest = counts.get(stream, (0, "none"))
        print(f"{stream}: records={count} latestUTC={latest}")
    if not exact:
        sys.exit("Could not attribute the query to the workload workspace alone.")
    if len(counts) != len(STREAMS):
        sys.exit("Both streams need recent events to confirm ingestion.")
    print("Post-migration ingestion verified for both streams.")
