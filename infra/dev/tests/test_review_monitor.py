import os
from unittest.mock import patch
import unittest
from review_monitor import review

SUB = "00000000-0000-0000-0000-000000000001"
DEST = (f"/subscriptions/{SUB}/resourceGroups/rg-lz-pilot-management-aue/providers/"
        "Microsoft.OperationalInsights/workspaces/log-lz-pilot-aue")


class MonitorReview(unittest.TestCase):
    def check(self, logs, dest=DEST):
        def query(*args):
            self.assertEqual(args[:4], ("rest", "--method", "get", "--url"))
            if "diagnosticSettings" in args[4]:
                return {"value": [{"properties": {"workspaceId": dest, "logs": logs}}]}
            return {"properties": {"appLogsConfiguration": {"destination": "log-analytics"}}}
        return review(SUB, query)

    def test_both_categories(self):
        mode, checks = self.check([{"category": c, "enabled": True} for c in
                                   ("ContainerAppSystemLogs", "ContainerAppConsoleLogs")],
                                  DEST.upper())
        self.assertEqual(mode, "log-analytics")
        self.assertTrue(all(checks.values()))

    def test_all_logs(self):
        self.assertTrue(all(self.check([{"categoryGroup": "allLogs", "enabled": True}])[1].values()))

    def test_wrong_workspace(self):
        for dest in (None, DEST + "-other", DEST.replace(SUB, SUB[:-1] + "2")):
            self.assertFalse(any(self.check([{"categoryGroup": "allLogs", "enabled": True}],
                                            dest)[1].values()))

    def test_disabled_and_missing(self):
        self.assertFalse(all(self.check([])[1].values()))
        checks = self.check([{"category": "ContainerAppConsoleLogs", "enabled": True},
                             {"category": "ContainerAppSystemLogs", "enabled": False}])[1]
        self.assertTrue(checks["ContainerAppConsoleLogs"])
        self.assertFalse(checks["ContainerAppSystemLogs"])

    @patch.dict(os.environ, {"REVIEW_STAGED_WORKLOAD": "true"})
    def test_staged_workload_only(self):
        logs = [{"categoryGroup": "allLogs", "enabled": True}]
        target = (f"/subscriptions/{SUB}/resourceGroups/rg-lz-observability-aue/providers/"
                  "Microsoft.OperationalInsights/workspaces/log-lz-workload-aue")
        self.assertTrue(all(self.check(logs, target)[1].values()))
        for wrong in (DEST, target.replace("workload", "protected"),
                      target.replace("workload", "vault-audit"), target.replace(SUB, SUB[:-1]+"2")):
            self.assertFalse(any(self.check(logs, wrong)[1].values()))

    @patch.dict(os.environ, {"REVIEW_STAGED_WORKLOAD": "invalid"})
    def test_reject_invalid_selection(self):
        with self.assertRaises(ValueError):
            self.check([])
