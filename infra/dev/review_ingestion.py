"""Query only counts and latest timestamps for the Stock Compare environment."""
from datetime import datetime, timezone
import json
import subprocess
from uuid import UUID

from review_vault import RG, read

CUTOVER = "2026-12-29T18:22:33.160081Z"
STREAMS = ("ContainerAppConsoleLogs", "ContainerAppSystemLogs")


def delivery(subscription, query=read):
    scope = f"/subscriptions/{UUID(subscription)}/resourceGroups"
    resource = (f"{scope}/{RG}/providers/Microsoft.App/managedEnvironments/"
                "cae-stock-compare-dev-aue")
    workspace = (f"{scope}/rg-lz-pilot-management-aue/providers/"
                 "Microsoft.OperationalInsights/workspaces/log-lz-pilot-aue")
    # Only the resource-scoped query endpoint. No message columns leave Azure.
    kql = f"""
union isfuzzy=true withsource=Src ContainerAppConsoleLogs, ContainerAppSystemLogs,
    ContainerAppConsoleLogs_CL, ContainerAppSystemLogs_CL, AzureDiagnostics
| where TimeGenerated > datetime({CUTOVER}) and TimeGenerated <= now()
| where _ResourceId =~ '{resource}'
| extend Kind = iff(Src endswith 'AzureDiagnostics', tostring(column_ifexists('Category','')), Src)
| extend Stream = case(Kind contains 'ContainerAppConsoleLogs', 'ContainerAppConsoleLogs',
                       Kind contains 'ContainerAppSystemLogs', 'ContainerAppSystemLogs', '')
| where isnotempty(Stream)
| summarize Records=count(), LatestUTC=max(TimeGenerated) by Stream
| project Stream, Records, LatestUTC
"""
    try:
        result = query("rest", "--method", "post", "--url",
                       f"https://api.loganalytics.azure.com/v1{resource}/query",
                       "--resource", "https://api.loganalytics.io",
                       "--headers", "Content-Type=application/json", "Prefer=include-permissions=true",
                       "--body", json.dumps({"query": kql, "timespan": "PT24H"}))
    except subprocess.CalledProcessError as exc:
        # Never print the response, resource identifiers, tokens or request body.
        details = str(exc.stderr).lower()
        if any(term in details for term in ("forbidden", "insufficientaccess", "authorizationfailed")):
            raise ValueError("Resource-context log query denied") from None
        if "failed to resolve" in details or "semanticerror" in details:
            raise ValueError("Log tables unavailable or inaccessible") from None
        raise ValueError("Azure Logs request failed") from None
    if result.get("error"):
        raise ValueError("Incomplete Azure Logs response")
    sources = result.get("permissions", {}).get("dataSources", [])
    exact = {item["resourceId"].lower() for item in sources} == {workspace.lower()}
    table = next((t for t in result["tables"] if t["name"] == "PrimaryResult"), None)
    if not table or [c["name"] for c in table["columns"]] != ["Stream", "Records", "LatestUTC"]:
        raise ValueError("Unexpected Azure Logs schema")
    counts = {}
    for stream, count, latest in table["rows"]:
        if stream not in STREAMS or stream in counts or type(count) is not int or count < 1:
            raise ValueError("Invalid aggregate")
        stamp = datetime.fromisoformat(latest.replace("Z", "+00:00"))
        if not datetime.fromisoformat(CUTOVER.replace("Z", "+00:00")) < stamp <= datetime.now(timezone.utc):
            raise ValueError("Unexpected timestamp")
        counts[stream] = (count, stamp.astimezone(timezone.utc).isoformat())
    return exact, counts
