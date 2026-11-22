"""Aggregate CEPII BACI to undirected country-pair totals for one year.

value(i, j) = exports i->j + exports j->i, in thousand USD, summed over all HS6
products. The year CSV inside the zip is streamed, never fully loaded.

Output: data/raw/work/trade_raw.json with BACI's own ISO3 codes (plus the
Taiwan mapping below); reconciliation with the map happens in build_all.py.
"""
import csv
import io
import json
import sys
import zipfile
from collections import defaultdict

from common import BACI_ZIP, BACI_URL, BACI_YEAR, BACI_RELEASE, BACI_HS, WORK, dump, download, ensure_dirs

# BACI code 490 "Other Asia, nes" is how UN-based trade data records Taiwan
# (its ISO3 column holds the placeholder S19). Mapped explicitly to TWN.
CODE_OVERRIDES = {"490": "TWN"}
# Groupings that are not countries: skipped (reported as dropped).
NOT_COUNTRIES = {"R20", "ZA1"}


def main(year=BACI_YEAR):
    ensure_dirs()
    download(BACI_URL, BACI_ZIP)
    zf = zipfile.ZipFile(BACI_ZIP)
    names = zf.namelist()
    cc_name = next(n for n in names if n.startswith("country_codes"))
    codes, cnames = {}, {}
    with zf.open(cc_name) as f:
        for r in csv.DictReader(io.TextIOWrapper(f, encoding="utf-8")):
            c = r["country_code"]
            codes[c] = CODE_OVERRIDES.get(c, r["country_iso3"])
            cnames[c] = r["country_name"]
    iso_names = {codes[c]: cnames[c] for c in codes}
    year_csv = f"BACI_{BACI_HS}_Y{year}_{BACI_RELEASE}.csv"
    if year_csv not in names:
        sys.exit(f"{year_csv} not in {BACI_ZIP}")

    agg = defaultdict(float)
    unmapped = defaultdict(float)
    rows = 0
    with zf.open(year_csv) as f:
        rd = csv.reader(io.TextIOWrapper(f, encoding="utf-8"))
        header = next(rd)
        ti, ii, ji, vi = (header.index(x) for x in ("t", "i", "j", "v"))
        for row in rd:
            rows += 1
            a, b = codes.get(row[ii]), codes.get(row[ji])
            v = float(row[vi])
            if a is None or b is None or a in NOT_COUNTRIES or b in NOT_COUNTRIES:
                unmapped[(row[ii], row[ji])] += v
                continue
            if a == b:
                continue
            agg[(a, b) if a < b else (b, a)] += v
    dropped = {}
    for (i, j), v in unmapped.items():
        for c in (i, j):
            if codes.get(c) is None or codes.get(c) in NOT_COUNTRIES:
                dropped[codes.get(c) or c] = dropped.get(codes.get(c) or c, 0) + v
    pairs = sorted([a, b, round(v)] for (a, b), v in agg.items() if round(v) > 0)
    dump(WORK / "trade_raw.json", {
        "year": year,
        "source": f"CEPII BACI {BACI_RELEASE}",
        "nomenclature": BACI_HS,
        "unit": "thousand USD",
        "csv_rows": rows,
        "names": iso_names,
        "non_country_flows_skipped": {k: round(v) for k, v in dropped.items()},
        "pairs": pairs,
    })
    print(f"BACI {BACI_HS} {BACI_RELEASE} {year}: {rows} rows -> {len(pairs)} undirected pairs")


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else BACI_YEAR)
