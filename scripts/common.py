"""Shared paths and helpers for the data pipeline."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
WORK = RAW / "work"          # intermediate files, gitignored with data/raw/
OUT = ROOT / "public" / "data"
SCRIPTS = ROOT / "scripts"

BACI_RELEASE = "V202601"
BACI_HS = "HS17"
BACI_YEAR = 2024
BACI_URL = f"https://www.cepii.fr/DATA_DOWNLOAD/baci/data/BACI_{BACI_HS}_{BACI_RELEASE}.zip"
BACI_ZIP = RAW / "baci" / f"BACI_{BACI_HS}_{BACI_RELEASE}.zip"

NE_URL = "https://naciscdn.org/naturalearth/{scale}/cultural/ne_{scale}_admin_0_countries.zip"
NE_ZIP = RAW / "ne" / "ne_{scale}_admin_0_countries.zip"


def ensure_dirs():
    for d in (RAW / "baci", RAW / "ne", WORK, OUT):
        d.mkdir(parents=True, exist_ok=True)


def dump(path, obj, compact=True):
    path = Path(path)
    with open(path, "w", encoding="utf-8") as f:
        if compact:
            json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
        else:
            json.dump(obj, f, ensure_ascii=False, indent=1)
        f.write("\n")


def load(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def download(url, dest, chunk=1 << 20):
    """Download url to dest (resumable, skips when already complete)."""
    import requests
    dest = Path(dest)
    dest.parent.mkdir(parents=True, exist_ok=True)
    head = requests.head(url, allow_redirects=True, timeout=60)
    head.raise_for_status()
    total = int(head.headers.get("content-length", 0))
    have = dest.stat().st_size if dest.exists() else 0
    if total and have == total:
        return dest
    headers = {"Range": f"bytes={have}-"} if have else {}
    with requests.get(url, stream=True, headers=headers, timeout=60) as r:
        r.raise_for_status()
        mode = "ab" if have and r.status_code == 206 else "wb"
        with open(dest, mode) as f:
            for part in r.iter_content(chunk):
                f.write(part)
    return dest
