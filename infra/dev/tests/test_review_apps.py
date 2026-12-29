import unittest

from review_apps import IDENTITY, RG, review

SUB = "00000000-0000-0000-0000-000000000001"
TENANT = "00000000-0000-0000-0000-000000000002"
CLIENT = "00000000-0000-0000-0000-000000000003"


class AppReview(unittest.TestCase):
    def setUp(self):
        self.api = {"external": False, "allowInsecure": False}
        self.web = {"external": True, "allowInsecure": False}
        self.identity = (f"/subscriptions/{SUB}/resourceGroups/{RG}/providers/"
                         f"Microsoft.ManagedIdentity/userAssignedIdentities/{IDENTITY}")
        self.validation = {"unauthenticatedClientAction": "RedirectToLoginPage",
                           "redirectToProvider": "azureactivedirectory"}
        self.aad = {
            "enabled": True,
            "registration": {"clientId": CLIENT,
                             "openIdIssuer": f"https://login.microsoftonline.com/{TENANT}/v2.0"},
            "validation": {"allowedAudiences": [CLIENT]},
        }

    def query(self, *args):
        self.assertEqual(args[:4], ("rest", "--method", "get", "--url"))
        url = args[4]
        if "/authConfigs/current?" in url:
            return {"properties": {
                "platform": {"enabled": True}, "httpSettings": {"requireHttps": True},
                "globalValidation": self.validation,
                "identityProviders": {"azureActiveDirectory": self.aad},
            }}
        api = "-api-" in url
        return {"properties": {"configuration": {"ingress": self.api if api else self.web}},
                "identity": {"userAssignedIdentities": {self.identity: {}}} if api else None}

    def test_expected(self):
        self.assertTrue(all(review(SUB, TENANT, self.query).values()))

    def test_exposure(self):
        self.api["external"] = True
        self.web["allowInsecure"] = True
        self.identity += "-other"
        self.assertEqual(list(review(SUB, TENANT, self.query).values()).count(False), 3)

    def test_sign_in_bypass_and_extra_audience(self):
        self.validation["excludedPaths"] = ["/v1"]
        self.aad["validation"]["allowedAudiences"].append("other")
        self.assertEqual(list(review(SUB, TENANT, self.query).values()).count(False), 2)

    def test_missing_evidence(self):
        del self.api["external"]
        with self.assertRaises(KeyError):
            review(SUB, TENANT, self.query)
