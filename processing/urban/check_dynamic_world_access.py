"""Record a public, unauthenticated Dynamic World access check; never export pixels."""
import requests

from common import now, write_json
from config import OUTPUT

CATALOG = "https://developers.google.com/earth-engine/datasets/catalog/GOOGLE_DYNAMICWORLD_V1"
ABOUT = "https://dynamicworld.app/about/index.html"
ASSET = "https://earthengine.googleapis.com/v1/projects/earthengine-public/assets/GOOGLE/DYNAMICWORLD/V1"


def check_access():
    checked_at = now()
    checks = []
    # Do not inherit .netrc credentials or an authenticated browser session.
    with requests.Session() as session:
        session.trust_env = False
        session.headers.update({"User-Agent": "AquaPulseResearch/0.1"})
        for name, url in [("official_catalog", CATALOG), ("official_public_explorer_about", ABOUT),
                          ("earth_engine_collection_metadata", ASSET)]:
            try:
                response = session.get(url, timeout=(15, 45))
                result = {"name": name, "url": url, "httpStatus": response.status_code,
                          "authenticationSent": False, "contentType": response.headers.get("Content-Type")}
                if "json" in (result["contentType"] or "").lower():
                    error = response.json().get("error", {})
                    result["apiStatus"] = error.get("status")
                    result["message"] = error.get("message", "")[:500]
                checks.append(result)
            except requests.RequestException as error:
                checks.append({"name": name, "url": url, "httpStatus": None,
                               "authenticationSent": False, "message": type(error).__name__})
    report = {"schemaVersion": 1, "generatedAt": checked_at, "kind": "access_verification",
              "status": "unavailable", "sources": [], "observations": [], "layers": [],
              "dataset": {"id": "GOOGLE/DYNAMICWORLD/V1", "startDate": "2015-06-27",
                          "pixelSizeMeters": 10, "license": "CC BY 4.0", "catalogUrl": CATALOG},
              "checks": checks,
              "decision": "No credential-free scientific pixel export was verified. Public documentation or visualization access is not a numeric export.",
              "warnings": ["No Dynamic World image, area, probability, or time-series value has been published by this access check.",
                           "Use an authorized Earth Engine project and a separately verified real export before integrating this dataset."]}
    write_json(OUTPUT / "dynamic-world-access.json", report)
    for result in checks:
        print(f"{result['name']}: HTTP {result['httpStatus']} {result.get('apiStatus', '')}", flush=True)
    return report


if __name__ == "__main__":
    check_access()
