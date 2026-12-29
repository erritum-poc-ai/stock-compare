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
        return self.response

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
