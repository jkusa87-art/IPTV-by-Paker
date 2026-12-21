"""Discover reachable official player pages from the reviewed registry. Never extract streams."""
import argparse
import datetime
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener

ROOT = Path(__file__).resolve().parents[1]

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

def probe(url):
    # No redirect following, cookies, credentials, or bypass of regional restrictions.
    try:
        req = Request(url, headers={"User-Agent": "PakerFreeTV-Catalog/1.0", "Accept": "text/html"})
        with build_opener(NoRedirect()).open(req, timeout=8) as response:
            if response.status == 200 and response.headers.get_content_type() in ("text/html", "application/xhtml+xml"):
                return "reachable"
    except HTTPError as exc:
        if exc.code in (404, 410):
            return "unavailable"
    except (URLError, TimeoutError, OSError):
        pass
    return "unknown"

def generate(seed, registry, previous, check=probe, date=None):
    existing = {c["id"] for c in previous.get("channels", [])} if previous else set()
    base = {c["id"] for c in seed["channels"]}
    approved = seed["channels"] + registry
    if len({c["id"] for c in approved}) != len(approved) or len({c["url"] for c in approved}) != len(approved):
        raise ValueError("Duplicate approved source")
    with ThreadPoolExecutor(max_workers=4) as executor:
        statuses = list(executor.map(lambda c: check(c["url"]), approved))
    channels = []
    for c, status in zip(approved, statuses):
        if status not in ("reachable", "unavailable", "unknown"):
            raise ValueError("Invalid probe status")
        if c["id"] in base or c["id"] in existing or status == "reachable":
            channels.append({**c, "pageStatus": status})
    channels.sort(key=lambda c: (c["country"], c["category"], c["name"].casefold(), c["id"]))
    return {"schema": 1, "reviewed": seed["reviewed"], "checked": date or datetime.datetime.now(datetime.timezone.utc).date().isoformat(),
            "channels": channels}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--previous", type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    seed = json.loads((ROOT / "shared/free-tv-catalog.json").read_text(encoding="utf-8"))
    registry = json.loads((ROOT / "shared/free-tv-registry.json").read_text(encoding="utf-8"))
    previous = json.loads(args.previous.read_text(encoding="utf-8")) if args.previous else None
    catalog = generate(seed, registry, previous)
    args.output.write_text(json.dumps(catalog, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Checked {len(seed['channels']) + len(registry)} approved sources; catalog size: {len(catalog['channels'])}")

if __name__ == "__main__":
    main()
