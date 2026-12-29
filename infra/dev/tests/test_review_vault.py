import json
import unittest
from review_vault import capabilities, firewall, review, RG, VAULT, SECRETS_USER


class AccessReview(unittest.TestCase):
    def setUp(self):
        self.scope = f"/subscriptions/example/resourceGroups/{RG}/providers/Microsoft.KeyVault/vaults/{VAULT}"
        self.principal = "00000000-0000-0000-0000-000000000001"
        self.vault = dict(network="Enabled", acl=None, id=self.scope, purge=True, soft=True, retention=7, rbac=True)
        self.rows = [dict(id="grant", scope=self.scope, principal=self.principal, role="/roles/" + SECRETS_USER)]
        self.extra = []

    def read(self, *args):
        if args[:2] == ("keyvault", "show"):
            return self.vault
        if args[:2] == ("identity", "show"):
            return self.principal
        if args[:3] == ("role", "definition", "list"):
            return []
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

    def test_overlap_and_direct_secret(self):
        other = dict(self.rows[0], id="private-id", kind="Group", scope="/subscriptions/example",
                     principal="00000000-0000-0000-0000-000000000002")
        self.rows.append(other)
        self.extra.append(dict(other, id="another", scope=self.scope + "/secrets/TIINGO-API-TOKEN"))
        report, _ = review(self.read)
        self.assertEqual(report["unique_other_grants"], 2)
        self.assertEqual(report["other_principals"], 1)
        self.assertEqual({r["scope"] for r in report["role_review"]}, {"subscription", "secret"})
        self.assertNotIn("private-id", json.dumps(report))
        self.assertNotIn(other["principal"], json.dumps(report))

    def test_role_exclusions(self):
        role = dict(permissions=[dict(actions=["*"], notActions=["microsoft.authorization/*"],
                                      dataActions=["*/getSecret/action"])])
        self.assertEqual(capabilities(role), "read secret, change vault")
        role["permissions"][0]["notDataActions"] = ["*"]
        self.assertEqual(capabilities(role), "change vault")

    def test_firewall_defaults_and_overrides(self):
        self.assertTrue(firewall(self.vault)["public_allow"])
        self.assertFalse(firewall(dict(self.vault, network="Disabled"))["public_allow"])
        self.assertFalse(firewall(dict(self.vault, acl={"defaultAction": "Deny"}))["public_allow"])
        with self.assertRaises(ValueError):
            firewall(dict(self.vault, acl={}))
