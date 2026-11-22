"""Check public/data against the contract. Exit code 1 on any failure."""
import sys
from common import OUT, load

fails = []


def check(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg)
    if not cond:
        fails.append(msg)


def pair_ok(p):
    return p[0] < p[1]


c = load(OUT / "countries.json")
t = load(OUT / "trade.json")
b = load(OUT / "borders.json")
bl = load(OUT / "blocs.json")
w = load(OUT / "world.json")

cl = c["countries"]
ids = [x["id"] for x in cl]
idset = set(ids)
check(ids == sorted(ids) and len(ids) == len(idset), f"countries.json: {len(ids)} unique ids sorted")
check(all(isinstance(x["id"], str) and len(x["id"]) == 3 and x["name"] for x in cl), "countries: 3-letter ids and names")
check(all(len(x["centroid"]) == 2 and -180 <= x["centroid"][0] <= 180 and -90 <= x["centroid"][1] <= 90 for x in cl), "countries: centroids in range")
check(all((x["gdp"] is None) == (x["gdpYear"] is None) and (x["gdp"] is None or x["gdp"] > 0) for x in cl), "countries: gdp/gdpYear consistent")
gdp = {x["id"]: x["gdp"] for x in cl}
check(gdp["USA"] > 1e13, f"GDP USA = {gdp['USA']:.3e} > 1e13")
check(c["year"] == t["year"], f"year {c['year']} equal in countries and trade")

# trade
tp = t["pairs"]
check(all(pair_ok(p) for p in tp), "trade: ids ordered AAA < BBB")
check(len({(p[0], p[1]) for p in tp}) == len(tp), f"trade: no duplicate pairs ({len(tp)})")
check(all(isinstance(p[2], int) and p[2] > 0 for p in tp), "trade: integer values > 0")
check(all(p[0] in idset and p[1] in idset for p in tp), "trade: all ids in countries.json")
partners = {i: {} for i in ids}
for a, z, v in tp:
    partners[a][z] = v
    partners[z][a] = v
check(all(partners[i] for i in ids), "every country has at least one trade partner")


def top(i, n=5):
    return [k for k, _ in sorted(partners[i].items(), key=lambda kv: -kv[1])[:n]]


for a, z in [("USA", "CHN"), ("DEU", "FRA"), ("CAN", "USA")]:
    check(z in top(a) and a in top(z), f"{a}-{z} in top 5 of both ({a}: {top(a)}, {z}: {top(z)})")
check(t["unit"] == "thousand USD" and t["source"].startswith("CEPII BACI"), f"trade meta: {t['source']}, {t['unit']}")

# borders
bp = b["pairs"]
bs = {tuple(p) for p in bp}
check(all(pair_ok(p) for p in bp), "borders: ids ordered AAA < BBB")
check(len(bs) == len(bp), f"borders: no duplicates ({len(bp)})")
check(all(p[0] in idset and p[1] in idset for p in bp), "borders: all ids in countries.json")
check(("ESP", "FRA") in bs and ("HRV", "SVN") in bs, "borders: ESP-FRA and HRV-SVN present")
check(("FRA", "GBR") not in bs, "borders: FRA-GBR absent")
check(("CAN", "USA") in bs and ("KOR", "PRK") in bs, "borders: CAN-USA and KOR-PRK present")

# blocs
check([x["id"] for x in bl["blocs"]] == ["eu", "nato", "asean", "brics", "au", "mercosur", "gcc"], "blocs: ids and order")
for x in bl["blocs"]:
    m = x["members"]
    check(set(m) <= idset and set(x["suspended"]) <= set(m) and m == sorted(m) and x["asOf"] and x["source"].startswith("http"),
          f"bloc {x['id']}: {len(m)} members in model (official {x['officialMemberCount']}, not in model {x['notInModel']}), suspended {x['suspended']}")
d = {x["id"]: x for x in bl["blocs"]}
check(len(d["eu"]["members"]) == 27 and len(d["nato"]["members"]) == 32 and len(d["gcc"]["members"]) == 6, "blocs: EU 27, NATO 32, GCC 6 complete")

# world.json
check(w["type"] == "Topology" and list(w["objects"]) == ["countries"], "world.json: Topology with single object 'countries'")
geoms = w["objects"]["countries"]["geometries"]
gids = [g["id"] for g in geoms]
check(len(gids) == len(set(gids)) and all(g.get("properties", {}).get("name") for g in geoms), f"world.json: {len(gids)} unique geometry ids with names")
inm = {g["id"] for g in geoms if g["properties"].get("inModel")}
check(inm == idset, f"world.json: inModel ids == countries.json ids ({len(inm)})")
check(all(isinstance(g["properties"].get("inModel"), bool) for g in geoms), "world.json: inModel boolean on every geometry")

print("\nFAILED: %d" % len(fails) if fails else "\nall checks passed")
sys.exit(1 if fails else 0)
