"""Allow only the original or staged workload destination, never platform or vault logs."""
import os
from uuid import UUID


def workload_destination(subscription):
    selection = os.environ.get("REVIEW_STAGED_WORKLOAD", "false")
    if selection == "true":
        group, workspace = "rg-lz-observability-aue", "log-lz-workload-aue"
    elif selection == "false":
        group, workspace = "rg-lz-pilot-management-aue", "log-lz-pilot-aue"
    else:
        raise ValueError("Unknown workload destination")
    return (f"/subscriptions/{UUID(subscription)}/resourceGroups/{group}/providers/"
            f"Microsoft.OperationalInsights/workspaces/{workspace}")
