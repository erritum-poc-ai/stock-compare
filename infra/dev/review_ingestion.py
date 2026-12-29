"""Query only counts and latest timestamps for the Stock Compare environment."""
from datetime import datetime, timezone
import json
import subprocess
from uuid import UUID

from review_vault import RG, read

CUTOVER = "2026-12-29T18:22:33.160081Z"
STREAMS = ("ContainerAppConsoleLogs", "ContainerAppSystemLogs")


class EvidenceError(ValueError):
    """Safe, fixed-category query failure without response contents."""


def _stream(subscription, name, query):
    if name not in STREAMS:
        raise EvidenceError("Unknown category")
    scope = f"/subscriptions/{UUID(subscription)}/resourceGroups"
    resource = (f"{scope}/{RG}/providers/Microsoft.App/managedEnvironments/"
                "cae-stock-compare-dev-aue")
    workspace = (f"{scope}/rg-lz-pilot-management-aue/providers/"
                 "Microsoft.OperationalInsights/workspaces/log-lz-pilot-aue")
    # Only the resource-scoped query endpoint. No message columns leave Azure.
    kql = f"""
{name}
| where TimeGenerated > datetime({CUTOVER}) and TimeGenerated <= now()
| where _ResourceId =~ '{resource}'
| summarize Records=count(), LatestUTC=max(TimeGenerated)
| where Records > 0
| extend Stream='{name}'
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
            raise EvidenceError("Resource-context log query denied") from None
        if "failed to resolve" in details or "semanticerror" in details:
            raise EvidenceError("Log tables unavailable or inaccessible") from None
        raise EvidenceError("Azure Logs request failed") from None
    if result.get("error"):
        details = json.dumps(result["error"]).lower()
        if "denied" in details or "insufficientaccess" in details:
            raise EvidenceError("Access denied for some log sources")
        if "failed to resolve" in details or "semanticerror" in details:
            raise EvidenceError("Table unavailable or inaccessible")
        raise EvidenceError("Incomplete Azure Logs response")
    sources = result.get("permissions", {}).get("dataSources", [])
    exact = {item["resourceId"].lower() for item in sources} == {workspace.lower()}
    table = next((t for t in result["tables"] if t["name"] == "PrimaryResult"), None)
    if not table or [c["name"] for c in table["columns"]] != ["Stream", "Records", "LatestUTC"]:
        raise EvidenceError("Unexpected Azure Logs schema")
    counts = {}
    for stream, count, latest in table["rows"]:
        if stream != name or stream in counts or type(count) is not int or count < 1:
            raise EvidenceError("Invalid aggregate")
        stamp = datetime.fromisoformat(latest.replace("Z", "+00:00"))
        if not datetime.fromisoformat(CUTOVER.replace("Z", "+00:00")) < stamp <= datetime.now(timezone.utc):
            raise EvidenceError("Unexpected timestamp")
        counts[stream] = (count, stamp.astimezone(timezone.utc).isoformat())
    return exact, counts

def delivery(subscription, query=read):
    exact = True
    counts = {}
    failed = False
    for name in STREAMS:
        try:
            matched, data = _stream(subscription, name, query)
        except EvidenceError as error:
            print(f"{name}: {error}")
            failed = True
            continue
        exact = exact and matched
        counts.update(data)
        count, latest = data.get(name, (0, "none"))
        print(f"{name}: records={count} latestUTC={latest} workspaceVerified={matched}")
    if failed:
        raise EvidenceError("Incomplete Azure Logs response")
    return exact, counts
