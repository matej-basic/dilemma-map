"""World Bank GDP (current USD, NY.GDP.MKTP.CD) by ISO3.

For each country the value for the requested year is used; if missing, the
latest earlier year within LOOKBACK years. Output: data/raw/work/gdp.json
({iso3: {"gdp": float, "year": int}}) plus the raw API pages in data/raw/wb/.
"""
import sys
import requests
from common import RAW, WORK, BACI_YEAR, dump, ensure_dirs

LOOKBACK = 10
API = "https://api.worldbank.org/v2"


def fetch(url, params):
    out, page = [], 1
    while True:
        r = requests.get(url, params={**params, "format": "json", "per_page": 20000, "page": page}, timeout=120)
        r.raise_for_status()
        meta, rows = r.json()
        out += rows or []
        if page >= meta["pages"]:
            return out
        page += 1


def main(year=BACI_YEAR):
    ensure_dirs()
    (RAW / "wb").mkdir(exist_ok=True)
    countries = fetch(f"{API}/country", {})
    dump(RAW / "wb" / "countries.json", countries)
    real = {c["id"] for c in countries if c["region"]["id"] != "NA"}   # NA = aggregates
    rows = fetch(f"{API}/country/all/indicator/NY.GDP.MKTP.CD", {"date": f"{year - LOOKBACK}:{year}"})
    dump(RAW / "wb" / "NY.GDP.MKTP.CD.json", rows)
    best = {}
    for r in rows:
        iso = r["countryiso3code"]
        if r["value"] is None or iso not in real:
            continue
        y = int(r["date"])
        if iso not in best or y > best[iso]["year"]:
            best[iso] = {"gdp": float(r["value"]), "year": y}
    dump(WORK / "gdp.json", best)
    n_exact = sum(1 for v in best.values() if v["year"] == year)
    print(f"GDP: {len(best)} countries, {n_exact} with year {year}, {len(best) - n_exact} fallback to earlier year")


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else BACI_YEAR)
