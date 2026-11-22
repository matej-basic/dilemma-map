"""Country shapes, label points and land-border pairs from Natural Earth admin-0.

Step 1 (this file, main): read NE 50m (shapes) and 10m (borders), assign each
feature an ISO3 id, merge features that share an id, compute a representative
label point and land-border pairs. Writes intermediates to data/raw/work/.
Step 2 (write_world, called by build_all.py once the country set is known):
simplify and write public/data/world.json as TopoJSON via mapshaper.

Id rules (NE quirks): ISO_A3_EH is preferred over ISO_A3 (it fixes France,
Norway); then explicit overrides below; otherwise the feature is dropped.
"""
import io
import json
import math
import subprocess
import sys
import zipfile
from collections import defaultdict

import shapefile
import shapely
from shapely.geometry import shape, mapping, Polygon, MultiPolygon
from shapely.ops import unary_union, polylabel
from shapely.strtree import STRtree

from common import NE_URL, NE_ZIP, WORK, OUT, download, dump, ensure_dirs

MAPSHAPER = "mapshaper@0.6.103"
BORDER_TOL = 0.005       # degrees (~500 m): gaps smaller than this count as touching

# ADM0_A3 -> id for features without usable ISO codes.
ID_OVERRIDES = {
    "KOS": "XKX",   # Kosovo: no ISO3, XKX is the World Bank / EU convention
    "SOL": "SOM",   # Somaliland: merged into Somalia (de jure)
    "CYN": "CYP",   # Northern Cyprus: merged into Cyprus (de jure)
}
# Dropped on purpose.
DROP = {
    "ATA": "Antarctica (no trade, no states)",
    "KAS": "Siachen Glacier (disputed, uninhabited, no trade)",
}


def read_ne(scale):
    zp = download(NE_URL.format(scale=scale), str(NE_ZIP).format(scale=scale))
    z = zipfile.ZipFile(zp)
    n = z.namelist()
    r = shapefile.Reader(shp=io.BytesIO(z.read(next(x for x in n if x.endswith(".shp")))),
                         dbf=io.BytesIO(z.read(next(x for x in n if x.endswith(".dbf")))),
                         encoding="utf-8")
    fields = [f[0] for f in r.fields[1:]]
    for sr in r.shapeRecords():
        yield dict(zip(fields, sr.record)), sr.shape.__geo_interface__


def feature_id(p):
    adm = p["ADM0_A3"]
    if adm in DROP:
        return None
    if adm in ID_OVERRIDES:
        return ID_OVERRIDES[adm]
    for k in ("ISO_A3_EH", "ISO_A3"):
        if p.get(k) and p[k] != "-99":
            return p[k]
    return None


def merged(scale):
    """-> ({id: geometry}, {id: name}, [(adm0, name, reason)] skipped)"""
    parts, names, skipped = defaultdict(list), {}, []
    area_of = defaultdict(float)
    for p, g in read_ne(scale):
        i = feature_id(p)
        if i is None:
            skipped.append((p["ADM0_A3"], p["NAME"], DROP.get(p["ADM0_A3"], "no ISO3 code in Natural Earth")))
            continue
        geom = shapely.make_valid(shape(g))
        parts[i].append(geom)
        a = geom.area
        if a >= area_of[i]:
            area_of[i], names[i] = a, (p.get("NAME_EN") or p["NAME"])
    return {i: unary_union(gs) for i, gs in parts.items()}, names, skipped


def label_point(geom):
    polys = [geom] if isinstance(geom, Polygon) else [g for g in geom.geoms if isinstance(g, Polygon)]
    def w(p):
        return p.area * math.cos(math.radians(p.centroid.y))
    main = max(polys, key=w)
    pt = polylabel(main, tolerance=0.05)
    return [round(pt.x, 3), round(pt.y, 3)]


def border_pairs(geoms):
    ids = sorted(geoms)
    tree = STRtree([geoms[i] for i in ids])
    out = set()
    for k, i in enumerate(ids):
        for m in tree.query(geoms[i], predicate="dwithin", distance=BORDER_TOL):
            j = ids[m]
            if j != i:
                out.add((min(i, j), max(i, j)))
    return sorted(out)


def main():
    ensure_dirs()
    g50, names, skipped50 = merged("50m")
    g10, _, skipped10 = merged("10m")
    feats = []
    meta = {}
    for i in sorted(g50):
        geom = g50[i]
        feats.append({"type": "Feature", "properties": {"id": i, "name": names[i]},
                      "geometry": mapping(geom)})
        meta[i] = {"name": names[i], "centroid": label_point(geom)}
    dump(WORK / "geo_all.geojson", {"type": "FeatureCollection", "features": feats})
    dump(WORK / "geo_meta.json", meta)
    pairs = border_pairs(g10)
    # Only ids that also exist at 50m can be used by the map.
    pairs = [p for p in pairs if p[0] in g50 and p[1] in g50]
    dump(WORK / "borders_raw.json", {"source": "Natural Earth 1:10m admin-0 (tolerance %.3f deg)" % BORDER_TOL,
                                     "pairs": [list(p) for p in pairs]})
    dump(WORK / "geo_skipped.json", {"50m": skipped50, "10m": skipped10})
    print(f"geo: {len(g50)} shapes (50m), {len(pairs)} land-border pairs (10m); skipped 50m: {skipped50}")


def write_world(model_ids):
    """public/data/world.json: every shape, property inModel marks the model set."""
    data = json.load(open(WORK / "geo_all.geojson", encoding="utf-8"))
    for f in data["features"]:
        f["properties"]["inModel"] = f["properties"]["id"] in model_ids
    tmp = WORK / "geo_flagged.geojson"
    dump(tmp, data)
    cmd = ["npx", "--yes", MAPSHAPER, str(tmp),
           "-simplify", "visvalingam", "weighted", "keep-shapes", "35%",
           "-rename-layers", "countries",
           "-o", str(OUT / "world.json"), "format=topojson", "id-field=id", "quantization=10000", "force"]
    subprocess.run(cmd, check=True)


if __name__ == "__main__":
    main()
