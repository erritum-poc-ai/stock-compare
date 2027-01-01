import os
import json
import unittest
from unittest.mock import patch
from datetime import datetime, timezone
from review_ingestion import delivery, STREAMS

SUB = "00000000-0000-0000-0000-000000000001"
DEST = (f"/subscriptions/{SUB}/resourceGroups/rg-lz-pilot-management-aue/providers/"
        "Microsoft.OperationalInsights/workspaces/log-lz-pilot-aue")


class DeliveryReview(unittest.TestCase):
    def setUp(self):
        output = patch("builtins.print")
        self.report = output.start()
        self.addCleanup(output.stop)
        self.rows = [[s, 3, "2026-12-29T18:24:01Z"] for s in STREAMS]
        self.sources = [{"resourceId": DEST}]
        self.response = {
            "permissions": {"dataSources": self.sources},
            "tables": [{"name": "PrimaryResult", "rows": self.rows,
                        "columns": [{"name": k} for k in ("Stream", "Records", "LatestUTC")]}]
        }
        clock = patch("review_ingestion.datetime", wraps=datetime)
        clock.start().now.return_value = datetime(2026, 12, 29, 19, tzinfo=timezone.utc)
        self.addCleanup(clock.stop)

    def query(self, *args):
        self.assertEqual(args[1:3], ("--method", "post"))
        self.assertTrue(args[4].endswith("/managedEnvironments/cae-stock-compare-dev-aue/query"))
        body = json.loads(args[-1])
        self.assertEqual(body["timespan"], "PT24H")
        self.assertIn("project Stream, Records, LatestUTC", body["query"])
        name = body["query"].strip().splitlines()[0]
        self.assertIn(name, STREAMS)
        self.assertNotIn("union", body["query"])
        import copy
        result = copy.deepcopy(self.response)
        result["tables"][0]["rows"] = [r for r in self.rows if r[0] == name or r[0] not in STREAMS]
        return result

    def test_complete(self):
        exact, counts = delivery(SUB, self.query)
        self.assertTrue(exact)
        self.assertEqual(set(counts), set(STREAMS))

    def test_empty_and_single_stream(self):
        self.rows.pop()
        self.assertEqual(len(delivery(SUB, self.query)[1]), 1)
        self.rows.clear()
        self.assertEqual(delivery(SUB, self.query)[1], {})

    def test_wrong_or_ambiguous_source(self):
        self.sources.append({"resourceId": DEST + "-other"})
        self.assertFalse(delivery(SUB, self.query)[0])
        self.sources.pop(0)
        self.assertFalse(delivery(SUB, self.query)[0])

    def test_incomplete(self):
        self.response["error"] = {"code": "PartialError"}
        with self.assertRaises(ValueError):
            delivery(SUB, self.query)

    def test_invalid_output(self):
        for row in [[STREAMS[0], 1, "2026-12-29T18:20:00Z"],
                    [STREAMS[0], 0, "2026-12-29T18:24:00Z"],
                    ["unexpected", 1, "2026-12-29T18:24:00Z"]]:
            self.rows[0] = row
            with self.assertRaises(ValueError):
                delivery(SUB, self.query)

    def test_checks_system_even_when_console_query_fails(self):
        seen = []

        def partial(*args):
            name = json.loads(args[-1])["query"].strip().splitlines()[0]
            seen.append(name)
            if name == STREAMS[0]:
                return {"error": {"code": "PartialError"}}
            return self.query(*args)

        with self.assertRaises(ValueError):
            delivery(SUB, partial)
        self.assertEqual(seen, list(STREAMS))
        self.assertIn("Incomplete Azure Logs response", str(self.report.call_args_list))
        self.assertIn("ContainerAppSystemLogs: records=3", str(self.report.call_args_list))

    @patch.dict(os.environ, {"REVIEW_STAGED_WORKLOAD": "true"})
    def test_staged_delivery_requires_exact_source(self):
        staged = (f"/subscriptions/{SUB}/resourceGroups/rg-lz-observability-aue/providers/"
                  "Microsoft.OperationalInsights/workspaces/log-lz-workload-aue")
        self.assertFalse(delivery(SUB, self.query)[0])
        self.sources.append({"resourceId": staged})
        self.assertFalse(delivery(SUB, self.query)[0])
        self.sources.pop(0)
        self.assertTrue(delivery(SUB, self.query)[0])
