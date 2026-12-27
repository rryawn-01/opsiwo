"""Build towns.js: every town that is the nearest one to some point at sea.

Usage: python build_towns.py cities500.txt ne_10m_land.shp towns.js
Needs numpy, scipy, pillow, and pyshp. Sources: GeoNames cities500 (CC BY 4.0), Natural Earth land (public domain).
"""
import json, sys
import numpy as np, shapefile
from PIL import Image, ImageDraw
from scipy.spatial import cKDTree

SKIP = {"PPLX", "PPLH", "PPLQ", "PPLW", "PPLCH"}  # city districts and places that no longer exist
STEP = 20  # grid cells per degree


def unit(lat, lon):
    a, o = np.radians(lat), np.radians(lon)
    return np.column_stack([np.cos(a) * np.cos(o), np.cos(a) * np.sin(o), np.sin(a)])


cities, land, out = sys.argv[1:4]
rows = [r for r in (l.rstrip("\n").split("\t") for l in open(cities, encoding="utf-8")) if r[7] not in SKIP]
tree = cKDTree(unit(np.array([float(r[4]) for r in rows]), np.array([float(r[5]) for r in rows])))

w, h = 360 * STEP, 180 * STEP
mask = Image.new("1", (w, h), 0)
draw = ImageDraw.Draw(mask)
rings = []
for s in shapefile.Reader(land).shapes():
    ends = list(s.parts[1:]) + [len(s.points)]
    for a, b in zip(s.parts, ends):
        p = s.points[a:b]
        area = sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(p, p[1:]))
        rings.append((area > 0, [((x + 180) * STEP, (90 - y) * STEP) for x, y in p]))
for hole, p in sorted(rings, key=lambda r: r[0]):  # land first, then holes
    draw.polygon(p, fill=0 if hole else 1)

used = np.zeros(len(rows), bool)
lon = (np.arange(w) + 0.5) / STEP - 180
for y, row in enumerate(np.asarray(mask)):
    sea = lon[~row | ~np.roll(row, 1) | ~np.roll(row, -1)]
    if len(sea):
        used[tree.query(unit(np.full(len(sea), 90 - (y + 0.5) / STEP), sea), workers=-1)[1]] = True

keep = sorted((r[8], r[1], round(float(r[4]), 3), round(float(r[5]), 3)) for r, u in zip(rows, used) if u)
by = {}
for cc, name, la, lo in keep:
    by.setdefault(cc, []).append(f"{name.replace('|', ' ').replace(';', ' ')}|{la:g}|{lo:g}")
with open(out, "w", encoding="utf-8") as f:
    f.write("// Coastal towns from GeoNames (geonames.org, CC BY 4.0). Built by tools/build_towns.py: do not edit by hand.\n")
    f.write("const TOWNS = " + json.dumps({k: ";".join(v) for k, v in by.items()}, ensure_ascii=False, separators=(",", ":")) + ";\n")
    f.write("if (typeof module !== 'undefined') module.exports = TOWNS;\n")
print(len(rows), "towns read,", len(keep), "kept")
