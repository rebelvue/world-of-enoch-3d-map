# OSM API extracts -> features.json (plan reference only: footprints, heights/levels/roof tags, walls, gates)
import os
OSMDIR=os.environ.get("OSMDIR","osm_wj")
import glob, json, xml.etree.ElementTree as ET
from shapely.geometry import Polygon, MultiPolygon, LineString
from shapely.ops import linemerge, polygonize, unary_union

nodes, ways, rels = {}, {}, {}
for f in sorted(glob.glob("/workspace/work/enoch/bld/%s/m_*.osm"%OSMDIR)):
    for el in ET.parse(f).getroot():
        t = {c.get("k"): c.get("v") for c in el if c.tag == "tag"}
        if el.tag == "node":
            nodes[el.get("id")] = (float(el.get("lon")), float(el.get("lat")), t)
        elif el.tag == "way":
            ways[el.get("id")] = ([c.get("ref") for c in el if c.tag == "nd"], t)
        elif el.tag == "relation":
            rels[el.get("id")] = ([(c.get("type"), c.get("ref"), c.get("role")) for c in el if c.tag == "member"], t)
print(len(nodes), len(ways), len(rels))

def wcoords(wid):
    w = ways.get(wid)
    if not w: return None
    try: return [nodes[n][:2] for n in w[0]]
    except KeyError: return None

out = []
def add(kind, geom, tags, oid):
    out.append({"kind": kind, "id": oid, "tags": tags, "geom": geom})

BKEYS = ("building", "building:part")
for wid, (nds, t) in ways.items():
    c = wcoords(wid)
    if not c: continue
    closed = len(nds) > 3 and nds[0] == nds[-1]
    if any(k in t for k in BKEYS) and closed and t.get("building") != "no":
        add("building" if "building" in t else "part", {"type": "Polygon", "coordinates": [c]}, t, "w" + wid)
    elif t.get("barrier") == "city_wall" or t.get("historic") == "city_wall":
        add("wall", {"type": "LineString", "coordinates": c}, t, "w" + wid)
    elif closed and (t.get("place") == "square" or (t.get("highway") == "pedestrian" and t.get("area") == "yes") or t.get("amenity") == "place_of_worship" or t.get("historic") or t.get("landuse") == "religious" or t.get("leisure") == "park" or t.get("man_made")):
        add("area", {"type": "Polygon", "coordinates": [c]}, t, "w" + wid)
    elif t.get("historic") == "city_gate" or t.get("man_made") or t.get("historic"):
        add("line", {"type": "LineString", "coordinates": c}, t, "w" + wid)

for rid, (mem, t) in rels.items():
    if t.get("type") not in ("multipolygon", "building"): continue
    if not (any(k in t for k in BKEYS) or t.get("amenity") == "place_of_worship" or t.get("historic") or t.get("landuse") == "religious"): continue
    outer = [LineString(wcoords(r)) for (ty, r, ro) in mem if ty == "way" and ro in ("outer", "") and wcoords(r)]
    inner = [LineString(wcoords(r)) for (ty, r, ro) in mem if ty == "way" and ro == "inner" and wcoords(r)]
    if not outer: continue
    po = list(polygonize(linemerge(outer))); pi = list(polygonize(linemerge(inner))) if inner else []
    if not po: continue
    g = unary_union(po)
    for h in pi: g = g.difference(h)
    polys = [g] if g.geom_type == "Polygon" else list(getattr(g, "geoms", []))
    for k, p in enumerate(polys):
        if p.geom_type != "Polygon" or p.area == 0: continue
        geom = {"type": "Polygon", "coordinates": [list(p.exterior.coords)] + [list(r.coords) for r in p.interiors]}
        kind = "building" if "building" in t else "part" if "building:part" in t else "area"
        add(kind, geom, t, "r%s_%d" % (rid, k))

for nid, (lon, lat, t) in nodes.items():
    if t.get("historic") == "city_gate" or t.get("barrier") == "city_wall" or (t.get("barrier") == "gate" and "name" in t) or t.get("man_made") in ("tower",):
        add("node", {"type": "Point", "coordinates": [lon, lat]}, t, "n" + nid)

json.dump(out, open("/workspace/work/enoch/bld/%s/features.json"%OSMDIR, "w"))
from collections import Counter
print(Counter(o["kind"] for o in out))
print("levels:", sum(1 for o in out if o["kind"] == "building" and "building:levels" in o["tags"]), "height:", sum(1 for o in out if "height" in o["tags"]))
print(Counter(o["tags"].get("building") for o in out if o["kind"] == "building").most_common(15))
print(Counter(o["tags"].get("roof:shape") for o in out if o["kind"] in ("building", "part")).most_common(10))
for o in out:
    if o["kind"] in ("node", "wall", "line") and ("gate" in json.dumps(o["tags"]).lower() or o["kind"] == "wall"):
        print(o["kind"], o["id"], {k: v for k, v in o["tags"].items() if k in ("name", "name:en", "historic", "barrier", "height")})
