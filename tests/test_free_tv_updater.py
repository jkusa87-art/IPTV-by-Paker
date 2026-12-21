import json
import unittest
from pathlib import Path
from tools.update_free_tv import generate

ROOT = Path(__file__).resolve().parents[1]
SEED = json.loads((ROOT / "shared/free-tv-catalog.json").read_text(encoding="utf-8"))
REGISTRY = json.loads((ROOT / "shared/free-tv-registry.json").read_text(encoding="utf-8"))

class CatalogTest(unittest.TestCase):
    def test_discovery_only_reachable(self):
        target = REGISTRY[0]
        result = generate(SEED, REGISTRY, None, lambda url: "reachable" if url == target["url"] else "unknown", "2026-12-21")
        self.assertEqual(len(result["channels"]), len(SEED["channels"]) + 1)
        self.assertEqual(result["checked"], "2026-12-21")
        self.assertEqual(next(c for c in result["channels"] if c["id"] == target["id"])["pageStatus"], "reachable")
    def test_failure_retains_existing_and_ignores_unknown(self):
        previous = {"channels": [REGISTRY[0], {"id": "evil", "url": "https://evil.example/"}]}
        result = generate(SEED, REGISTRY, previous, lambda _: "unavailable")
        self.assertEqual({c["id"] for c in result["channels"]}, {c["id"] for c in SEED["channels"]} | {REGISTRY[0]["id"]})
        self.assertTrue(all(c["pageStatus"] == "unavailable" for c in result["channels"]))
    def test_sort(self):
        result = generate(SEED, REGISTRY, None, lambda _: "reachable")
        keys = [(c["country"], c["category"], c["name"].casefold(), c["id"]) for c in result["channels"]]
        self.assertEqual(keys, sorted(keys))

if __name__ == "__main__":
    unittest.main()
