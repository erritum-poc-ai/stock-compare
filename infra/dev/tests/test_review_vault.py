import json
import unittest
from review_vault import review, RG, VAULT, SECRETS_USER


class AccessReview(unittest.TestCase):
    def setUp(self):
        self.scope = f"/subscriptions/example/resourceGroups/{RG}/providers/Microsoft.KeyVault/vaults/{VAULT}"
        self.principal = "00000000-0000-0000-0000-000000000001"
        self.vault = dict(id=self.scope, purge=True, soft=True, retention=7, rbac=True)
        self.rows = [dict(scope=self.scope, principal=self.principal, role="/roles/" + SECRETS_USER)]
        self.extra = []

    def read(self, *args):
        if args[:2] == ("keyvault", "show"):
            return self.vault
        if args[:2] == ("identity", "show"):
            return self.principal
        self.assertEqual(args[:3], ("role", "assignment", "list"))
        self.assertIn("--include-inherited", args)
        return self.rows + (self.extra if "/secrets/" in args[4] else [])

    def test_count_other_principals_without_identifiers(self):
        self.rows.append(dict(self.rows[0], principal="00000000-0000-0000-0000-000000000002"))
        report, matches = review(self.read)
        self.assertTrue(matches)
        self.assertEqual(report["vault_other_grants_to_review"], 1)
        for value in (self.principal, self.scope, SECRETS_USER):
            self.assertNotIn(value, json.dumps(report))

    def test_extra_secret_permission(self):
        self.extra.append(dict(self.rows[0], role="/roles/other"))
        self.assertFalse(review(self.read)[1])

    def test_overbroad_scope(self):
        self.rows[0]["scope"] = "/subscriptions/example"
        self.assertFalse(review(self.read)[1])

    def test_recovery_disabled(self):
        self.vault["purge"] = False
        self.assertFalse(review(self.read)[1])

    def test_no_visible_roles(self):
        self.rows.clear()
        self.assertFalse(review(self.read)[1])
