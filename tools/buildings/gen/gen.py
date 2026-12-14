# Enoch building generator: OSM footprints are only a plan reference; every building is synthesised from zero.
# Output: per Web-Mercator z17 tile, LOD0/LOD1/LOD2 meshes in a compact gzip binary (.ebt) + index.json.
import json, math, os, sys, gzip, struct, hashlib
import numpy as np
import xml.etree.ElementTree as ET, glob
from shapely.geometry import shape, Polygon, Point, LineString, MultiPolygon, box
from shapely.ops import unary_union
from shapely import affinity
from shapely.strtree import STRtree
import mapbox_earcut as earcut

OSMDIR = os.environ.get("OSMDIR", "/workspace/work/enoch/bld/osm_wj")
OUT = os.environ.get("OUT", "/workspace/work/enoch/bld/out/buildings")
BBOX = (31.7785, 35.2110, 31.7875, 35.2235)  # lat0, lon0, lat1, lon1 (pilot)
Z = 17
MPD = 20015000.0 / 180.0  # metres per degree of latitude, same constant as the map (R = 10 units = 20,015 km)

LAYERS = ["stone", "ashlar", "roof", "paving", "roof_tiles", "dome_green", "gold", "plaster", "door", "trisim",
          "window", "shopfront", "metal", "solar", "railing", "awning", "ac", "curtain", "marble", "dome_lead"]
L = {n: i for i, n in enumerate(LAYERS)}

def h32(*a):
    return int(hashlib.md5(("|".join(map(str, a))).encode()).hexdigest()[:8], 16) / 2 ** 32

# ---------------------------------------------------------------- mesh accumulator
class Mesh:
    def __init__(s):
        s.P = []; s.N = []; s.U = []; s.M = []; s.A = []; s.W = []; s.B = []; s.I = []; s.n = 0
        s.bid = 0
    def _push(s, pts, nrm, uvs, mat, ao, win):
        b = s.n
        for p, uv, a in zip(pts, uvs, ao):
            s.P.append(p); s.N.append(nrm); s.U.append(uv); s.M.append(mat); s.A.append(a); s.W.append(win); s.B.append(s.bid)
        s.n += len(pts)
        return b
    def tri_list(s, pts, tris, nrm, uvs, mat, ao=None, win=0):
        """pts: list of 3D, tris: flat index list (any winding) -> oriented to nrm"""
        if ao is None: ao = [1.0] * len(pts)
        b = s._push(pts, nrm, uvs, mat, ao, win)
        P = np.asarray(pts, float); nv = np.asarray(nrm, float)
        for k in range(0, len(tris), 3):
            i, j, l = tris[k], tris[k + 1], tris[k + 2]
            c = np.cross(P[j] - P[i], P[l] - P[i])
            if c @ nv < 0: j, l = l, j
            s.I += [b + i, b + j, b + l]
    def quad(s, a, b, c, d, uvs, mat, ao=None, win=0, nrm=None):
        a, b, c, d = map(np.asarray, (a, b, c, d))
        if nrm is None:
            n = np.cross(b - a, d - a)
            if np.linalg.norm(n) < 1e-9: n = np.cross(c - b, a - b)
            ln = np.linalg.norm(n)
            if ln < 1e-12: return
            n = n / ln
        else: n = np.asarray(nrm)
        s.tri_list([a, b, c, d], [0, 1, 2, 0, 2, 3], n, uvs, mat, ao, win)
    def arrays(s):
        return (np.asarray(s.P, np.float64).reshape(-1, 3), np.asarray(s.N, np.float32).reshape(-1, 3), np.asarray(s.U, np.float32).reshape(-1, 2),
                np.asarray(s.M, np.uint8), np.asarray(s.A, np.float32), np.asarray(s.W, np.uint8), np.asarray(s.B, np.uint16), np.asarray(s.I, np.uint32))

def E(e, n, u):  # (east, north, up) -> mesh coords x=E, y=U, z=N
    return np.array([e, u, n], float)

# ---------------------------------------------------------------- facade primitives
class Frame:
    """wall plane: p0 -> p1 in plan (east, north), outward normal no; (u, v, w) -> 3D"""
    def __init__(s, p0, p1):
        s.p0 = np.asarray(p0, float); d = np.asarray(p1, float) - s.p0; s.L = float(np.hypot(*d)); s.t = d / s.L
        s.no = np.array([s.t[1], -s.t[0]])  # right-hand normal = outward for CCW rings
    def P(s, u, v, w=0.0):
        q = s.p0 + s.t * u + s.no * w
        return E(q[0], q[1], v)
    def nrm(s, sgn=1):
        return E(s.no[0] * sgn, s.no[1] * sgn, 0)

def arch_outline(u0, u1, v0, v1, kind):
    """opening outline in (u, v), CCW. kind: rect / round / pointed / segment"""
    w = u1 - u0
    if kind == "rect": return [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    if kind == "round":
        r = w / 2; vs = v1 - r; pts = [(u0, v0), (u1, v0), (u1, vs)]
        for k in range(1, 8): a = math.pi * k / 8; pts.append((u0 + r + r * math.cos(a), vs + r * math.sin(a)))
        pts.append((u0, vs)); return pts
    if kind == "segment":
        rise = w * 0.14; vs = v1 - rise; pts = [(u0, v0), (u1, v0), (u1, vs)]
        for k in range(1, 6): t = k / 6; pts.append((u1 - w * t, vs + rise * math.sin(math.pi * t)))
        pts.append((u0, vs)); return pts
    if kind == "pointed":
        r = w * 0.82; vs = v1 - math.sqrt(r * r - (r - w / 2) ** 2); pts = [(u0, v0), (u1, v0), (u1, vs)]
        cx = u1 - r  # right arc centred left
        a0 = 0; a1 = math.acos((r - w / 2) / r)
        for k in range(1, 5): a = a0 + (a1 - a0) * k / 5; pts.append((cx + r * math.cos(a), vs + r * math.sin(a)))
        pts.append((u0 + w / 2, v1))
        cx2 = u0 + r
        for k in range(4, 0, -1): a = a0 + (a1 - a0) * k / 5; pts.append((cx2 - r * math.cos(a), vs + r * math.sin(a)))
        pts.append((u0, vs)); return pts
    raise ValueError(kind)

def tri2d(outer, holes=()):
    rings = [np.asarray(outer, np.float64)] + [np.asarray(h, np.float64) for h in holes]
    verts = np.concatenate(rings)
    ends = np.cumsum([len(r) for r in rings]).astype(np.uint32)
    return verts, earcut.triangulate_float64(verts, ends).tolist()

# ---------------------------------------------------------------- building synthesis
class Bld:
    pass

def ring_ccw(c):
    c = list(c)
    if c[0] == c[-1]: c = c[:-1]
    a = 0
    for i in range(len(c)):
        x0, y0 = c[i]; x1, y1 = c[(i + 1) % len(c)]; a += x0 * y1 - x1 * y0
    return c if a > 0 else c[::-1]

def offset_ring(c, d):
    """mitred offset of a CCW ring (d>0 outward)"""
    n = len(c); out = []
    for i in range(n):
        p = np.asarray(c[i]); a = np.asarray(c[i - 1]); b = np.asarray(c[(i + 1) % n])
        t0 = p - a; t0 /= np.linalg.norm(t0); t1 = b - p; t1 /= np.linalg.norm(t1)
        n0 = np.array([t0[1], -t0[0]]); n1 = np.array([t1[1], -t1[0]])
        m = n0 + n1; lm = np.linalg.norm(m)
        if lm < 1e-6: m = n0; k = 1
        else:
            m /= lm; k = 1 / max(0.35, m @ n0)
        out.append(p + m * d * k)
    return out

def sweep(mesh, ring, prof, mat, closed=True, uscale=1.0, ao=1.0):
    """sweep a (d, y) profile along a CCW ring with mitred corners (cornices, string courses, copings)"""
    offs = [offset_ring(ring, d) for d, y in prof]
    n = len(ring)
    for k in range(len(prof) - 1):
        (d0, y0), (d1, y1) = prof[k], prof[k + 1]
        u = 0
        for i in range(n if closed else n - 1):
            j = (i + 1) % n
            a = E(*offs[k][i], y0); b = E(*offs[k][j], y0); c = E(*offs[k + 1][j], y1); dd = E(*offs[k + 1][i], y1)
            Ls = float(np.hypot(*(np.asarray(ring[j]) - ring[i])))
            vlen = math.hypot(d1 - d0, y1 - y0)
            mesh.quad(a, b, c, dd, [(u, y0), (u + Ls, y0), (u + Ls, y0 + vlen), (u, y0 + vlen)], mat, [ao] * 4)
            u += Ls

def flat_cap(mesh, ring, holes, y, mat, up=True, ao=1.0):
    verts, tris = tri2d(ring, holes)
    pts = [E(x, z, y) for x, z in verts]
    mesh.tri_list(pts, tris, E(0, 0, 1 if up else -1), [(x, z) for x, z in verts], mat, [ao] * len(pts))

def box3(mesh, cx, cz, y0, sx, sz, sy, ang, mat, ao=1.0, top_mat=None, uv_unit=False, skip_bottom=True):
    """oriented box (for rooftop gear, balconies); ang = heading of sx axis in plan"""
    ca, sa = math.cos(ang), math.sin(ang)
    def p(i, j, k):
        x = (i - 0.5) * sx; z = (j - 0.5) * sz
        return E(cx + x * ca - z * sa, cz + x * sa + z * ca, y0 + k * sy)
    faces = [((0, 0, 0), (1, 0, 0), (1, 0, 1), (0, 0, 1), sx, sy), ((1, 1, 0), (0, 1, 0), (0, 1, 1), (1, 1, 1), sx, sy),
             ((1, 0, 0), (1, 1, 0), (1, 1, 1), (1, 0, 1), sz, sy), ((0, 1, 0), (0, 0, 0), (0, 0, 1), (0, 1, 1), sz, sy),
             ((0, 0, 1), (1, 0, 1), (1, 1, 1), (0, 1, 1), sx, sz)]
    if not skip_bottom: faces.append(((0, 1, 0), (1, 1, 0), (1, 0, 0), (0, 0, 0), sx, sz))
    for fi, (a, b, c, d, w, h) in enumerate(faces):
        uv = [(0, 0), (1, 0), (1, 1), (0, 1)] if uv_unit else [(0, 0), (w, 0), (w, h), (0, h)]
        m = top_mat if (fi == 4 and top_mat is not None) else mat
        cen = np.mean([p(*a), p(*b), p(*c), p(*d)], 0); ctr = E(cx, cz, y0 + sy / 2)
        nn = np.cross(p(*b) - p(*a), p(*d) - p(*a)); nn /= np.linalg.norm(nn) + 1e-12
        if (cen - ctr) @ nn < 0: nn = -nn
        mesh.quad(p(*a), p(*b), p(*c), p(*d), uv, m, [ao] * 4, nrm=nn)

def cyl(mesh, cx, cz, y0, r, h, seg, mat, axis=None, ao=1.0, caps=True):
    """vertical cylinder (axis None) or horizontal along heading `axis` (water-heater tanks)"""
    pts = []
    for k in range(seg + 1):
        a = 2 * math.pi * k / seg
        pts.append((math.cos(a), math.sin(a), a))
    for k in range(seg):
        c0, s0, a0 = pts[k]; c1, s1, a1 = pts[k + 1]
        if axis is None:
            A = E(cx + r * c0, cz + r * s0, y0); B_ = E(cx + r * c1, cz + r * s1, y0); C = E(cx + r * c1, cz + r * s1, y0 + h); D = E(cx + r * c0, cz + r * s0, y0 + h)
            nm = E((c0 + c1) / 2, (s0 + s1) / 2, 0)
        else:
            ca, sa = math.cos(axis), math.sin(axis); hl = h / 2
            def q(c, s, t): return E(cx + t * ca - r * c * sa, cz + t * sa + r * c * ca, y0 + r + r * s)
            A = q(c0, s0, -hl); B_ = q(c1, s1, -hl); C = q(c1, s1, hl); D = q(c0, s0, hl)
            cm, sm = (c0 + c1) / 2, (s0 + s1) / 2
            nm = E(-cm * sa, cm * ca, sm)
        mesh.quad(A, B_, C, D, [(r * a0, 0), (r * a1, 0), (r * a1, h), (r * a0, h)], mat, [ao] * 4, nrm=nm / (np.linalg.norm(nm) + 1e-9))
    if caps:
        if axis is None:
            ring = [(cx + r * c, cz + r * s) for c, s, a in pts[:-1]]
            flat_cap(mesh, ring, [], y0 + h, mat, True, ao)

def dome(mesh, cx, cz, y0, rx, rz, rise, mat, seg=16, rings=6, onion=0.0, ao=1.0, sx=None):
    """spherical/onion dome over an ellipse rx x rz (the map's east-west stretch is applied by the loader, not here)"""
    prof = []
    for k in range(rings + 1):
        t = k / rings
        if onion > 0:  # bulb: widens then pinches to a point
            rr = math.sin(math.pi * (0.15 + 0.85 * t) * 0.999) * (1 + onion * math.sin(math.pi * t) * 0.6) * (1 - t ** 3)
            yy = rise * (1 - math.cos(math.pi * t / 2) ** 1.0) if False else rise * t ** 0.85
            rr = max(rr, 0) if t < 1 else 0
            prof.append((rr, yy))
        else:
            a = math.pi / 2 * t
            prof.append((math.cos(a), rise * math.sin(a)))
    if onion > 0:
        m0 = prof[0][0]; prof = [(r / max(1e-6, max(p[0] for p in prof)), y) for r, y in prof]
    for k in range(rings):
        (r0, y0_), (r1, y1_) = prof[k], prof[k + 1]
        for i in range(seg):
            a0 = 2 * math.pi * i / seg; a1 = 2 * math.pi * (i + 1) / seg
            P = lambda r, y, a: E(cx + rx * r * math.cos(a), cz + rz * r * math.sin(a), y0 + y)
            A = P(r0, y0_, a0); B_ = P(r0, y0_, a1); C = P(r1, y1_, a1); D = P(r1, y1_, a0)
            nm = np.cross(B_ - A, D - A) if r1 > 1e-6 else np.cross(B_ - A, C - A)
            ln = np.linalg.norm(nm)
            if ln < 1e-12: continue
            nm /= ln
            if (A - E(cx, cz, y0)) @ nm < 0: nm = -nm
            arc = (rx + rz) / 2
            if r1 < 1e-6:
                mesh.tri_list([A, B_, C], [0, 1, 2], nm, [(a0 * arc, y0_), (a1 * arc, y0_), ((a0 + a1) / 2 * arc, y1_)], mat, [ao] * 3)
            else:
                mesh.quad(A, B_, C, D, [(a0 * arc * r0, y0_), (a1 * arc * r0, y0_), (a1 * arc * r1, y1_), (a0 * arc * r1, y1_)], mat, [ao] * 4, nrm=nm)

# ---------------------------------------------------------------- load OSM
def load():
    F = json.load(open(f"{OSMDIR}/features.json"))
    lat_c = (BBOX[0] + BBOX[2]) / 2
    roads = []
    for f in sorted(glob.glob(f"{OSMDIR}/m_*.osm")):
        root = ET.parse(f).getroot(); nd = {}
        for el in root:
            if el.tag == "node": nd[el.get("id")] = (float(el.get("lon")), float(el.get("lat")))
        for el in root:
            if el.tag != "way": continue
            t = {c.get("k"): c.get("v") for c in el if c.tag == "tag"}
            hw = t.get("highway")
            if hw in ("primary", "secondary", "tertiary", "pedestrian", "residential", "living_street", "unclassified", "trunk", "footway", "service"):
                c = [nd[c.get("ref")] for c in el if c.tag == "nd" and c.get("ref") in nd]
                if len(c) > 1: roads.append((hw, c, t.get("name:en", t.get("name", ""))))
    return F, roads

def to_local(lon, lat, lat0, lon0):
    return ((lon - lon0) * MPD * math.cos(math.radians(lat0)), (lat - lat0) * MPD)

def tile_of(lat, lon):
    n = 2 ** Z; x = int((lon + 180) / 360 * n)
    s = math.sin(math.radians(lat)); y = int((0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * n)
    return x, y

def tile_center(x, y):
    n = 2 ** Z; lon = (x + 0.5) / n * 360 - 180
    lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (y + 0.5) / n))))
    return lat, lon

# ---------------------------------------------------------------- style + layout
COMMERCIAL_ST = ("jaffa", "yafo", "ben yehuda", "king george", "agripas", "hanevi", "shamai", "salomon", "hillel", "etz", "mahane", "machane", "bezalel", "strauss", "shmuel hanavi", "luntz", "rivlin", "nahalat", "kiach", "hillel")

def street_class(edge_mid_out, roads_tree, roads):
    p = Point(edge_mid_out)
    best = None
    for i in roads_tree.query(p.buffer(9)):
        hw, ls, name = roads[i]
        d = ls.distance(p)
        if d < 9 and (best is None or d < best[0]): best = (d, hw, name)
    if not best: return None
    d, hw, name = best
    nm = name.lower()
    if hw in ("primary", "secondary", "tertiary", "trunk", "pedestrian") or any(k in nm for k in COMMERCIAL_ST): return "shop"
    if hw in ("footway", "service"): return "lane"
    return "street"

def plan_building(b, others_tree, others, roads_tree, roads):
    """decide floors, openings per edge (shared by all LODs)"""
    r = lambda *k: h32(b.id, *k)
    b.edges = []
    rings = [b.outer] + b.holes
    for ri, ring in enumerate(rings):
        n = len(ring)
        for i in range(n):
            p0, p1 = ring[i], ring[(i + 1) % n]
            if ri > 0:  # courtyards: keep the ring CCW-outward convention -> inner rings are reversed so normals face the yard
                pass
            fr = Frame(p0, p1)
            if fr.L < 0.3: continue
            # party wall test: points 0.6 m outside inside another footprint?
            party = 0
            for t in (0.2, 0.5, 0.8):
                q = fr.p0 + fr.t * fr.L * t + fr.no * 0.6
                pt = Point(q)
                for j in others_tree.query(pt):
                    if others[j][0] != b.id and others[j][1].contains(pt): party += 1; break
            e = dict(fr=fr, party=party >= 2, ring=ri, ops=[])
            if not e["party"]:
                mid = fr.p0 + fr.t * fr.L * 0.5 + fr.no * 4
                e["street"] = street_class(mid, roads_tree, roads) if ri == 0 else "yard"
            b.edges.append(e)
    # entrance edge: longest street-facing outer edge
    cand = [e for e in b.edges if not e["party"] and e["ring"] == 0 and e["fr"].L > 3.2]
    ent = max(cand, key=lambda e: e["fr"].L + (20 if e.get("street") in ("street", "shop") else 0)) if cand else None
    for ei, e in enumerate(b.edges):
        fr = e["fr"]
        if e["party"] or fr.L < 2.2: continue
        bay = b.bay
        nb = max(1, int((fr.L - 1.0) // bay))
        if fr.L < bay + 0.8: nb = 1
        u0 = (fr.L - nb * bay) / 2
        balc_col = [r(ei, k, "bc") < b.balc for k in range(nb)]
        for f in range(b.levels):
            v0 = b.floor_y[f]; fh = b.floor_y[f + 1] - v0
            for k in range(nb):
                cu = u0 + bay * (k + 0.5)
                rr = r(ei, f, k)
                if f == 0:
                    st = e.get("street")
                    if b.style == "tower" and st:
                        ow = bay - 0.5; e["ops"].append(dict(kind="shop", u0=cu - ow / 2, u1=cu + ow / 2, v0=0.0, v1=min(3.4, fh - 0.5), depth=0.3, arch="rect", closed=rr < 0.1, awn=False, f=f))
                    elif st == "shop" or (b.shops and st == "street"):
                        ow = min(bay - 0.5, 3.2)
                        arch = "rect" if b.style != "old" else ("segment" if rr < 0.6 else "pointed")
                        e["ops"].append(dict(kind="shop", u0=cu - ow / 2, u1=cu + ow / 2, v0=0.0, v1=min(3.1, fh - 0.6), depth=0.3, arch=arch, closed=rr < 0.18, awn=r(ei, k, "aw") < 0.35, f=f))
                    elif e is ent and k == nb // 2:
                        e["ops"].append(dict(kind="door", u0=cu - 0.75, u1=cu + 0.75, v0=0.0, v1=2.5, depth=0.45, arch="round" if b.style == "old" else "rect", f=f))
                    elif rr < 0.55 and fh > 2.6:
                        w = 1.0 if b.style == "old" else 1.3
                        e["ops"].append(dict(kind="win", u0=cu - w / 2, u1=cu + w / 2, v0=1.1, v1=min(2.6, fh - 0.4), depth=0.3, arch=b.warch if b.style == "old" else "rect", sh=r(ei, f, k, "s"), f=f))
                    continue
                if b.style == "tower":
                    w = bay - 0.6
                    e["ops"].append(dict(kind="win", u0=cu - w / 2, u1=cu + w / 2, v0=v0 + 0.5, v1=v0 + fh - 0.35, depth=0.22, arch="rect", sh=rr * 0.6, f=f))
                    continue
                if balc_col[k] and b.style == "modern" and fh > 2.8:
                    w = min(bay - 0.5, 2.6)
                    e["ops"].append(dict(kind="balc", u0=cu - w / 2, u1=cu + w / 2, v0=v0 + 0.15, v1=v0 + 2.45, depth=0.25, arch="rect", sh=rr, f=f, proj=(r(ei, k, "pj") < 0.6)))
                    continue
                if rr < b.wdens:
                    w = b.wwidth
                    hh = 1.45 if b.style == "modern" else 1.75
                    v1 = min(v0 + 0.9 + hh, v0 + fh - 0.35)
                    e["ops"].append(dict(kind="win", u0=cu - w / 2, u1=cu + w / 2, v0=v0 + 0.9, v1=v1, depth=0.28 if b.style == "modern" else 0.38, arch=b.warch, sh=r(ei, f, k, "s"), f=f,
                                         ac=(b.style == "modern" and r(ei, f, k, "ac") < 0.22)))

def setup_building(b):
    r = lambda *k: h32(b.id, *k)
    t = b.tags
    area = b.poly.area
    lv = None
    try: lv = int(float(t.get("building:levels", "x")))
    except: pass
    hh = None
    try: hh = float(t.get("height", "x").split()[0])
    except: pass
    if b.hipped:
        b.style = "old"
    elif (lv or 0) >= 10 or (hh or 0) > 34:
        b.style = "tower"
    else:
        b.style = "modern" if r("st") < 0.82 else "old"
    if lv is None:
        if hh: lv = max(1, int(round((hh - 1.5) / 3.2)))
        elif b.style == "old": lv = 1 + int(r("lv") * 2.6) if area < 400 else 2 + int(r("lv") * 2)
        else:
            lv = (2 if area < 90 else 3 if area < 200 else 4) + int(r("lv") * 3)
            if t.get("building") in ("retail", "commercial", "office"): lv = max(lv, 3)
    lv = max(1, min(lv, 40))
    g = 4.0 if b.style != "old" else 3.6
    up = 3.1 if b.style == "modern" else 3.35 if b.style == "tower" else 3.5
    b.floor_y = [0.0] + [g + up * k for k in range(lv)]
    b.levels = lv
    b.H = b.floor_y[-1] + (0.3 if b.style != "old" else 0.4)
    if hh and not b.hipped: b.H = max(b.H, hh - 1.0)  # parapet 1 m on top
    b.min_h = 0.0
    try: b.min_h = float(t.get("min_height", "0"))
    except: pass
    b.parapet = 0.0 if b.hipped else (1.05 if b.style != "tower" else 1.4)
    b.bay = 3.2 + 0.8 * r("bay") if b.style == "modern" else 3.0 + 0.5 * r("bay") if b.style == "old" else 3.0
    b.balc = 0.0 if b.style != "modern" else (0.15 + 0.45 * r("balc"))
    b.wdens = 0.85 if b.style == "modern" else 0.75
    b.wwidth = 1.2 + 0.4 * r("ww") if b.style == "modern" else 0.95 + 0.2 * r("ww")
    b.warch = "rect" if b.style != "old" else ["round", "segment", "pointed", "rect"][int(r("wa") * 3.99)]
    b.shops = t.get("building") in ("retail", "commercial") or "shop" in t
    b.tint = (0.94 + 0.12 * r("t1"), 0.94 + 0.1 * r("t2"))
    b.curtain = b.style == "tower" and r("cw") < 0.35

def hip_roof(mesh, b, lod):
    """distance-to-eave roof (straight-skeleton-like hips) over the footprint, red clay tiles, with eaves"""
    ov = 0.45 if lod < 2 else 0.3
    slope = 0.62
    poly = b.poly.buffer(ov, join_style=2, mitre_limit=2.5)
    if poly.geom_type != "Polygon": poly = max(poly.geoms, key=lambda g: g.area)
    poly = poly.simplify(0.15)
    step = 1.0 if lod == 0 else 1.8 if lod == 1 else 3.0
    bd = poly.exterior
    pts = []
    for ring in [poly.exterior] + list(poly.interiors):
        Lr = ring.length; k = max(4, int(Lr / step))
        pts += [ring.interpolate(Lr * i / k).coords[0] for i in range(k)]
        pts += list(ring.coords)[:-1]
    x0, y0, x1, y1 = poly.bounds
    gx, gy = np.meshgrid(np.arange(x0 + step / 2, x1, step), np.arange(y0 + step / 2, y1, step))
    import shapely
    cand = np.c_[gx.ravel(), gy.ravel()]
    inside = shapely.contains_xy(poly, cand[:, 0], cand[:, 1])
    cand = cand[inside]
    if len(cand):
        dd = shapely.distance(shapely.points(cand), poly.boundary)
        cand = cand[dd > step * 0.35]
    P = np.unique(np.round(np.r_[np.asarray(pts), cand], 3), axis=0)
    from scipy.spatial import Delaunay
    tri = Delaunay(P)
    S = tri.simplices
    cen = P[S].mean(1)
    ok = shapely.contains_xy(poly, cen[:, 0], cen[:, 1])
    S = S[ok]
    dist = shapely.distance(shapely.points(P), poly.boundary)
    cap = 6.5
    Hh = np.minimum(dist * slope, cap)
    base = b.H - ov * slope
    for s in S:
        A, B_, C = [E(P[i][0], P[i][1], base + Hh[i]) for i in s]
        n = np.cross(B_ - A, C - A); ln = np.linalg.norm(n)
        if ln < 1e-9: continue
        n /= ln
        if n[1] < 0: n = -n
        # uv: across-slope u, down-slope v (tile rows follow the eaves)
        gdir = np.array([n[0], n[2]]); gl = np.linalg.norm(gdir)
        gdir = gdir / gl if gl > 1e-6 else np.array([1.0, 0.0])
        tdir = np.array([-gdir[1], gdir[0]])
        uv = [(float(P[i] @ tdir), float(-(P[i] @ gdir) * 1.18)) for i in s]
        mesh.tri_list([A, B_, C], [0, 1, 2], n, uv, L["roof_tiles"], [1.0, 1.0, 1.0])
    # fascia + soffit along the eave
    ring = ring_ccw(list(poly.exterior.coords))
    if lod < 2:
        sweep(mesh, ring, [(0.0, base - 0.18), (0.0, base + 0.02)], L["plaster"])
        inner = ring_ccw(list(b.poly.exterior.coords))
        # soffit: horizontal underside between wall line and eave
        try:
            soff = poly.difference(b.poly)
            for g in ([soff] if soff.geom_type == "Polygon" else list(soff.geoms)):
                if g.area < 0.05: continue
                v, t = tri2d(ring_ccw(list(g.exterior.coords)), [list(h.coords)[:-1] for h in g.interiors])
                mesh.tri_list([E(x, z, base - 0.18) for x, z in v], t, E(0, 0, -1), [(x, z) for x, z in v], L["plaster"], [0.6] * len(v))
        except Exception:
            pass

def wall_face(mesh, b, e, lod, top):
    fr = e["fr"]
    v_lo = -3.0 if b.min_h == 0 else b.min_h
    ao = [1.0] * 4
    mat = L["stone"] if b.style != "old" else L["ashlar"]
    if b.curtain and not e["party"]: mat = L["curtain"]
    ops = e["ops"] if lod == 0 else []
    holes = []
    for o in ops:
        if o["kind"] == "balc" and o.get("proj") is None: pass
        holes.append(arch_outline(o["u0"], o["u1"], o["v0"] + (0.001 if o["v0"] <= 0 else 0), o["v1"], o["arch"]))
    # openings reaching the ground: cut the outline as a notch instead of a hole -> build outer polygon manually
    ground_ops = [h for h, o in zip(holes, ops) if o["v0"] <= 0.01]
    inner_holes = [h for h, o in zip(holes, ops) if o["v0"] > 0.01]
    outer = [(0, v_lo), (fr.L, v_lo), (fr.L, top), (0, top)]
    if ground_ops:
        # wall below grade + piers between ground openings: polygon walking along v=0 with notches
        base = [(fr.L, top), (0, top), (0, 0)]
        seq = []
        for h in sorted(ground_ops, key=lambda h: h[0][0]):
            # h starts (u0,v0),(u1,v0),(u1,..)...(u0,..): notch goes up the left side, over the arch, down the right side
            u0 = h[0][0]; u1 = h[1][0]
            arch = h[2:]  # from (u1, vs) round to (u0, vs)
            seq += [(u0, 0)] + arch[::-1] + [(u1, 0)]
        outer = [(0, top)] + [(0, 0)] + seq + [(fr.L, 0), (fr.L, top)]
        outer = outer[::-1]
        # below-grade strip
        mesh.quad(fr.P(0, v_lo), fr.P(fr.L, v_lo), fr.P(fr.L, 0), fr.P(0, 0), [(0, v_lo), (fr.L, v_lo), (fr.L, 0), (0, 0)], mat, [0.5, 0.5, 0.6, 0.6], nrm=fr.nrm())
    try:
        v, t = tri2d(outer, inner_holes)
    except Exception:
        v, t = tri2d([(0, v_lo), (fr.L, v_lo), (fr.L, top), (0, top)])
    pts = [fr.P(u, vv) for u, vv in v]
    mesh.tri_list(pts, t, fr.nrm(), [(u, vv) for u, vv in v], mat, [1.0] * len(pts))
    # openings: reveals + pane + sill/frames
    for o, h in zip(ops, holes):
        dpt = o["depth"]
        win = 1 + int(h32(b.id, o["u0"], o["v0"]) * 199) if o["kind"] in ("win", "balc") else (200 + int(h32(b.id, o["u0"]) * 55) if o["kind"] == "shop" else 0)
        n = len(h)
        for i in range(n):
            if o["v0"] <= 0.01 and i == 0: continue  # no reveal on the threshold line
            a = h[i]; c = h[(i + 1) % n]
            A = fr.P(a[0], a[1], 0); B_ = fr.P(c[0], c[1], 0); C = fr.P(c[0], c[1], -dpt); D = fr.P(a[0], a[1], -dpt)
            # normal points into the opening (towards its centre)
            cu = (o["u0"] + o["u1"]) / 2; cv = (o["v0"] + o["v1"]) / 2
            mid = fr.P((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, 0); cen = fr.P(cu, cv, 0)
            nn = np.cross(B_ - A, D - A); nn /= (np.linalg.norm(nn) + 1e-12)
            if (cen - mid) @ nn < 0: nn = -nn
            seg = math.hypot(c[0] - a[0], c[1] - a[1])
            mesh.quad(A, B_, C, D, [(0, 0), (seg, 0), (seg, dpt), (0, dpt)], mat, [0.85, 0.85, 0.55, 0.55], nrm=nn)
        # pane
        uw = o["u1"] - o["u0"]; vh = o["v1"] - o["v0"]
        kind = o["kind"]
        if kind == "shop":
            pm = L["trisim"] if o.get("closed") else L["shopfront"]
            win2 = 0 if o.get("closed") else win
            v2, t2 = tri2d(h)
            mesh.tri_list([fr.P(u, vv, -dpt) for u, vv in v2], t2, fr.nrm(), [((u - o["u0"]) / uw, (vv - o["v0"]) / vh) for u, vv in v2], pm, [0.6] * len(v2), win2)
            if o.get("awn"):
                y0 = o["v1"] + 0.25
                A = fr.P(o["u0"] - 0.2, y0, 0.02); B_ = fr.P(o["u1"] + 0.2, y0, 0.02); C = fr.P(o["u1"] + 0.2, y0 - 0.55, 1.2); D = fr.P(o["u0"] - 0.2, y0 - 0.55, 1.2)
                mesh.quad(A, B_, C, D, [(0, 1), (uw + 0.4, 1), (uw + 0.4, 0), (0, 0)], L["awning"], [0.9] * 4)
                mesh.quad(B_, A, D, C, [(0, 1), (uw + 0.4, 1), (uw + 0.4, 0), (0, 0)], L["awning"], [0.5] * 4)
            else:  # sign band: a shallow fascia box above the shopfront
                y0 = o["v1"] + 0.15
                box_on_wall(mesh, fr, o["u0"], o["u1"], y0, y0 + 0.55, 0.06, L["metal"] if h32(b.id, o["u0"], "sg") < 0.5 else L["plaster"])
            continue
        if kind == "door":
            v2, t2 = tri2d(h)
            mesh.tri_list([fr.P(u, vv, -dpt) for u, vv in v2], t2, fr.nrm(), [((u - o["u0"]) / uw, (vv - o["v0"]) / vh) for u, vv in v2], L["door"], [0.55] * len(v2))
            box_on_wall(mesh, fr, o["u0"] - 0.35, o["u1"] + 0.35, o["v1"] + 0.05, o["v1"] + 0.2, 0.9, L["plaster"])  # entrance canopy
            continue
        # windows and balcony doors: glass with a roller shutter partly down
        sh = o.get("sh", 0.5)
        frac = 0.0 if sh < 0.45 else min(0.95, (sh - 0.45) * 2.0)
        if b.style == "old":
            frac = 0.0
        vs = o["v1"] - vh * frac
        if frac > 0.02 and o["arch"] == "rect":
            mesh.quad(fr.P(o["u0"], vs, -dpt), fr.P(o["u1"], vs, -dpt), fr.P(o["u1"], o["v1"], -dpt), fr.P(o["u0"], o["v1"], -dpt), [(0, 0), (1, 0), (1, frac), (0, frac)], L["trisim"], [0.6] * 4, nrm=fr.nrm())
            mesh.quad(fr.P(o["u0"], o["v0"], -dpt), fr.P(o["u1"], o["v0"], -dpt), fr.P(o["u1"], vs, -dpt), fr.P(o["u0"], vs, -dpt), [(0, 0), (1, 0), (1, 1), (0, 1)], L["window"], [0.6] * 4, win, nrm=fr.nrm())
        else:
            v2, t2 = tri2d(h)
            mesh.tri_list([fr.P(u, vv, -dpt) for u, vv in v2], t2, fr.nrm(), [((u - o["u0"]) / uw, (vv - o["v0"]) / vh) for u, vv in v2], L["window"], [0.6] * len(v2), win)
            if b.style == "old":  # open wooden shutters folded against the wall
                for side in (-1, 1):
                    uu = o["u0"] - 0.03 - uw / 2 if side < 0 else o["u1"] + 0.03
                    sv1 = min(o["v1"], o["v0"] + vh)
                    box_on_wall(mesh, fr, uu, uu + uw / 2, o["v0"], sv1 - (uw / 2 if o["arch"] == "round" else 0), 0.04, L["door"], unit=True)
        if kind == "win":
            box_on_wall(mesh, fr, o["u0"] - 0.08, o["u1"] + 0.08, o["v0"] - 0.07, o["v0"], 0.06, L["stone"] if b.style != "old" else L["ashlar"])  # sill
            if b.style == "old" and o["arch"] == "rect":
                box_on_wall(mesh, fr, o["u0"] - 0.12, o["u1"] + 0.12, o["v1"], o["v1"] + 0.25, 0.04, L["ashlar"])  # lintel
            if o.get("ac"):
                cu = (o["u0"] + o["u1"]) / 2
                box_on_wall(mesh, fr, cu - 0.42, cu + 0.42, o["v0"] - 0.85, o["v0"] - 0.25, 0.32, L["ac"], unit=True)
        if kind == "balc" and o.get("proj"):
            y = o["v0"] - 0.15
            u0, u1 = o["u0"] - 0.3, o["u1"] + 0.3
            box_on_wall(mesh, fr, u0, u1, y - 0.18, y, 1.35, L["stone"])  # slab
            hgt = 1.05
            for (a, c2) in (((u0, 1.35), (u1, 1.35)), ((u1, 1.35), (u1, 0.0)), ((u0, 0.0), (u0, 1.35))):
                A = fr.P(a[0], y, a[1]); B_ = fr.P(c2[0], y, c2[1]); C = fr.P(c2[0], y + hgt, c2[1]); D = fr.P(a[0], y + hgt, a[1])
                ln = math.hypot(c2[0] - a[0], c2[1] - a[1])
                mesh.quad(A, B_, C, D, [(0, 0), (ln, 0), (ln, 1), (0, 1)], L["railing"], [0.9] * 4)
                mesh.quad(B_, A, D, C, [(0, 0), (ln, 0), (ln, 1), (0, 1)], L["railing"], [0.9] * 4)
        elif kind == "balc":  # loggia railing flush with the wall
            A = fr.P(o["u0"], o["v0"], -0.02); B_ = fr.P(o["u1"], o["v0"], -0.02); C = fr.P(o["u1"], o["v0"] + 1.0, -0.02); D = fr.P(o["u0"], o["v0"] + 1.0, -0.02)
            mesh.quad(A, B_, C, D, [(0, 0), (uw, 0), (uw, 1), (0, 1)], L["railing"], [0.8] * 4)

def box_on_wall(mesh, fr, u0, u1, v0, v1, d, mat, unit=False):
    pts = lambda w: [fr.P(u0, v0, w), fr.P(u1, v0, w), fr.P(u1, v1, w), fr.P(u0, v1, w)]
    a = pts(0); o = pts(d)
    uw, vh = u1 - u0, v1 - v0
    uvf = [(0, 0), (1, 0), (1, 1), (0, 1)] if unit else [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    mesh.quad(o[0], o[1], o[2], o[3], uvf, mat, [1.0] * 4, nrm=fr.nrm())
    sides = [((0, 1), E(0, 0, -1)), ((1, 2), None), ((2, 3), E(0, 0, 1)), ((3, 0), None)]
    for (i, j), nn in sides:
        A, B_, C, D = a[i], a[j], o[j], o[i]
        nrm = np.cross(B_ - A, D - A); nrm /= (np.linalg.norm(nrm) + 1e-12)
        cen = (o[0] + o[2]) / 2 - fr.nrm() * d / 2
        if ((A + C) / 2 - cen) @ nrm < 0: nrm = -nrm
        ln = float(np.linalg.norm(B_ - A))
        mesh.quad(A, B_, C, D, [(0, 0), (ln, 0), (ln, d), (0, d)], mat if not unit else L["metal"] if mat == L["ac"] else mat, [0.8] * 4, nrm=nrm)

def decal(mesh, fr, o, mat, win, off=0.03):
    uw = o["u1"] - o["u0"]; vh = o["v1"] - o["v0"]
    mesh.quad(fr.P(o["u0"], o["v0"], off), fr.P(o["u1"], o["v0"], off), fr.P(o["u1"], o["v1"], off), fr.P(o["u0"], o["v1"], off), [(0, 0), (1, 0), (1, 1), (0, 1)], mat, [0.75] * 4, win, nrm=fr.nrm())

def rooftop(mesh, b, lod):
    """flat-roof life: solar water heaters (dud shemesh), stair/lift room, AC condensers, water tanks"""
    if b.hipped or b.poly.area < 30: return
    inner = b.poly.buffer(-1.3)
    if inner.is_empty: return
    if inner.geom_type != "Polygon": inner = max(inner.geoms, key=lambda g: g.area)
    import shapely
    y = b.H
    placed = []
    def spot(rad, key):
        x0, y0, x1, y1 = inner.bounds
        for k in range(40):
            p = (x0 + (x1 - x0) * h32(b.id, key, k, 1), y0 + (y1 - y0) * h32(b.id, key, k, 2))
            if not inner.contains(Point(p).buffer(rad * 0.7)): continue
            if any(math.hypot(p[0] - q[0], p[1] - q[1]) < rad + qr for q, qr in placed): continue
            placed.append((p, rad)); return p
        return None
    # orientation: longest edge heading
    oe = max(b.edges, key=lambda e: e["fr"].L) if b.edges else None
    ang = math.atan2(oe["fr"].t[1], oe["fr"].t[0]) if oe else 0.0
    if b.style != "tower" and b.poly.area > 60:
        p = spot(2.2, "stair")
        if p:
            sx, sz = 3.2 + h32(b.id, "sx"), 2.6 + h32(b.id, "sz")
            box3(mesh, p[0], p[1], y, sx, sz, 2.7, ang, L["stone"] if b.style != "old" else L["plaster"], top_mat=L["roof"])
            if lod == 0:  # door on the stair room
                ca, sa = math.cos(ang), math.sin(ang)
                fx = p[0] + sa * (sz / 2 + 0.02); fz = p[1] - ca * (sz / 2 + 0.02)
                fr = Frame((fx - ca * 0.45, fz - sa * 0.45), (fx + ca * 0.45, fz + sa * 0.45))
                mesh.quad(fr.P(0, y), fr.P(0.9, y), fr.P(0.9, y + 2.1), fr.P(0, y + 2.1), [(0, 0), (1, 0), (1, 1), (0, 1)], L["door"], [0.8] * 4, nrm=fr.nrm())
    if b.style == "tower":
        p = spot(4.0, "lift")
        if p: box3(mesh, p[0], p[1], y, 6.0, 5.0, 4.0, ang, L["stone"], top_mat=L["roof"])
    nsol = min(14, int(b.poly.area / 55) + (1 if b.poly.area > 40 else 0)) if b.style != "tower" else 0
    for k in range(nsol):
        p = spot(1.3, ("sol", k))
        if not p: continue
        # collectors face south (-north): tilt 40 deg, 1.0 x 2.0 m pair + horizontal tank behind
        sa = math.pi  # facing -N
        ca2, sa2 = 1.0, 0.0
        w, d, tilt = 2.1, 1.9, math.radians(40)
        hgt = d * math.sin(tilt); run = d * math.cos(tilt)
        x0, z0 = p[0] - w / 2, p[1] - run / 2
        A = E(x0, z0, y + 0.3); B_ = E(x0 + w, z0, y + 0.3); C = E(x0 + w, z0 + run, y + 0.3 + hgt); D = E(x0, z0 + run, y + 0.3 + hgt)
        mesh.quad(A, B_, C, D, [(0, 0), (1, 0), (1, 1), (0, 1)], L["solar"], [1.0] * 4)
        mesh.quad(B_, A, D, C, [(0, 0), (1, 0), (1, 1), (0, 1)], L["metal"], [0.5] * 4)
        if lod == 0:
            cyl(mesh, p[0], z0 + run + 0.25, y + 0.25 + hgt - 0.1, 0.32, 1.6, 10, L["plaster"] if h32(b.id, k, "tk") < 0.7 else L["metal"], axis=0.0)
            for sx in (x0 + 0.1, x0 + w - 0.15):  # stand legs
                box3(mesh, sx, z0 + run * 0.5, y, 0.05, run, 0.3 + hgt * 0.5, 0.0, L["metal"])
        else:
            box3(mesh, p[0], z0 + run + 0.25, y + hgt, 1.6, 0.6, 0.6, 0.0, L["plaster"])
    if lod == 0:
        nac = min(8, int(b.poly.area / 90))
        for k in range(nac):
            p = spot(0.7, ("ac", k))
            if p: box3(mesh, p[0], p[1], y, 0.9, 0.4, 0.7, ang + (math.pi / 2 if h32(b.id, k, "acr") < 0.5 else 0), L["ac"], top_mat=L["metal"], uv_unit=True)
        if h32(b.id, "wt") < 0.35:
            p = spot(0.8, "wt")
            if p: cyl(mesh, p[0], p[1], y, 0.65, 1.3, 12, L["metal"])

def gen_building(mesh, b, lod):
    top = b.H + b.parapet
    for e in b.edges:
        wall_face(mesh, b, e, lod, top)
        if lod >= 1:
            for o in e["ops"]:
                if lod == 2 and o["kind"] == "balc": o = dict(o, proj=False)
                if o["kind"] == "shop":
                    decal(mesh, e["fr"], o, L["trisim"] if o.get("closed") else L["shopfront"], 0 if o.get("closed") else 200 + int(h32(b.id, o["u0"]) * 55))
                elif o["kind"] == "door": decal(mesh, e["fr"], o, L["door"], 0)
                else: decal(mesh, e["fr"], o, L["window"], 1 + int(h32(b.id, o["u0"], o["v0"]) * 199))
                if lod == 1 and o["kind"] == "balc" and o.get("proj"):
                    fr = e["fr"]; y = o["v0"] - 0.15
                    box_on_wall(mesh, fr, o["u0"] - 0.3, o["u1"] + 0.3, y - 0.18, y, 1.35, L["stone"])
                    mesh.quad(fr.P(o["u0"] - 0.3, y, 1.35), fr.P(o["u1"] + 0.3, y, 1.35), fr.P(o["u1"] + 0.3, y + 1.05, 1.35), fr.P(o["u0"] - 0.3, y + 1.05, 1.35), [(0, 0), (1, 0), (1, 1), (0, 1)], L["railing"], [0.9] * 4)
    rings = [b.outer] + b.holes
    if b.hipped:
        hip_roof(mesh, b, lod)
        flat_cap(mesh, b.outer, b.holes, b.H - 0.02, L["plaster"], up=False)  # ceiling under the eave
    else:
        flat_cap(mesh, b.outer, b.holes, b.H, L["roof"])
        if b.parapet > 0:
            # parapet: inner face + coping (outer face is the wall itself, already up to `top`)
            for ri, ring in enumerate(rings):
                rr = ring
                prof_in = [(-0.25, b.H), (-0.25, top - 0.06)]
                sweep(mesh, rr, prof_in, L["stone"] if b.style != "old" else L["ashlar"], ao=0.85)
                sweep(mesh, rr, [(-0.29, top - 0.06), (-0.29, top), (0.05, top), (0.05, top - 0.06), (0.0, top - 0.06)], L["stone"])
        if lod < 2 and b.style != "old":
            for ring in rings:  # cornice band at roof slab level
                sweep(mesh, ring, [(0.0, b.H - 0.35), (0.07, b.H - 0.3), (0.07, b.H - 0.05), (0.0, b.H)], L["stone"])
    if lod == 0 and b.style in ("modern", "old"):
        for ring in rings:  # string courses between floors (thin projecting bands)
            for f in range(1, b.levels):
                yv = b.floor_y[f]
                sweep(mesh, ring, [(0.0, yv - 0.12), (0.04, yv - 0.1), (0.04, yv + 0.02), (0.0, yv + 0.04)], L["stone"] if b.style != "old" else L["ashlar"])
        for ring in rings:  # plinth course
            sweep(mesh, ring, [(0.0, 0.7), (0.05, 0.66), (0.05, -0.3)], L["stone"] if b.style != "old" else L["ashlar"], ao=0.7)
    if lod < 2:
        rooftop(mesh, b, lod)

# ---------------------------------------------------------------- AO bake from a 2.5D surface model
def bake_ao(P, N, A, dsm, org, res):
    """horizon-based sky visibility from the DSM, multiplied into the per-vertex local AO.
    P: (n,3) global metres (x=E, y=up above ground, z=N)."""
    H, W = dsm.shape
    dirs8 = np.array([[math.cos(a), math.sin(a)] for a in np.linspace(0, 2 * math.pi, 12, endpoint=False)])
    dists = np.array([0.8, 1.6, 3.2, 6.4, 12.8, 25.6, 51.2])
    out = np.empty(len(P), np.float32)
    CH = 200000
    for s in range(0, len(P), CH):
        p = P[s:s + CH]; nrm = N[s:s + CH]
        nh = nrm[:, [0, 2]]; nhl = np.linalg.norm(nh, axis=1)
        wall = nhl > 0.7
        base = p[:, [0, 2]] + np.where(wall[:, None], nh / np.maximum(nhl, 1e-6)[:, None] * 0.35, 0)
        y = p[:, 1] + 0.05
        vis = np.zeros(len(p)); wsum = np.zeros(len(p))
        for d in dirs8:
            facing = (nh @ d) / np.maximum(nhl, 1e-6)
            use = np.where(wall, facing > -0.05, True)
            hmax = np.full(len(p), -1.0)
            for r in dists:
                q = base + d * r
                ix = ((q[:, 0] - org[0]) / res).astype(int); iz = ((q[:, 1] - org[1]) / res).astype(int)
                ok = (ix >= 0) & (ix < W) & (iz >= 0) & (iz < H)
                hh = np.zeros(len(p)); hh[ok] = dsm[iz[ok], ix[ok]]
                hmax = np.maximum(hmax, (hh - y) / r)
            sa = np.sin(np.arctan(np.maximum(hmax, 0)))  # occluded fraction of this azimuth
            w = np.where(use, np.where(wall, np.maximum(facing, 0.1), 1.0), 0.0)
            vis += w * (1 - sa); wsum += w
        v = vis / np.maximum(wsum, 1e-6)
        out[s:s + CH] = 0.25 + 0.75 * v
    return out * A

# ---------------------------------------------------------------- packing (.ebt)
def pack(path, mesh_arrays, buildings, center, extra):
    P, Nn, U, M, A, Wn, B, I = mesh_arrays
    nv = len(P)
    pos = np.round(P * 100).astype(np.int32)
    assert np.abs(pos).max() < 32767, ("tile extent", np.abs(P).max(0))
    pos = pos.astype(np.int16)
    nrm = np.clip(np.round(Nn * 127), -127, 127).astype(np.int8)
    uvw = np.where(np.abs(U) > 120, np.mod(U, 24.0), U)  # keep long facades in range; 24 m divides every world period
    uv = np.clip(np.round(uvw * 256), -32767, 32767).astype(np.int16)
    ao = np.clip(np.round(A * 255), 0, 255).astype(np.uint8)
    idx = I.astype(np.uint32) if nv > 65535 else I.astype(np.uint16)
    hdr = dict(v=1, nv=int(nv), ni=int(len(I)), i32=bool(nv > 65535), center=center, b=buildings, layers=LAYERS, **extra)
    hj = json.dumps(hdr, separators=(",", ":")).encode()
    hj += b" " * ((4 - len(hj) % 4) % 4)
    parts = [b"EBT1", struct.pack("<I", len(hj)), hj]
    def add(a):
        bb = a.tobytes(); parts.append(bb); pad = (4 - len(bb) % 4) % 4; parts.append(b"\0" * pad)
    add(pos); add(nrm); add(uv); add(M); add(ao); add(Wn); add(B); add(idx)
    raw = b"".join(parts)
    with open(path, "wb") as f: f.write(gzip.compress(raw, 9))
    return len(raw), os.path.getsize(path)

# ---------------------------------------------------------------- main
def main():
    F, roads_ll = load()
    lat_c = (BBOX[0] + BBOX[2]) / 2; lon_c = (BBOX[1] + BBOX[3]) / 2
    G = lambda lon, lat: to_local(lon, lat, lat_c, lon_c)
    roads = [(hw, LineString([G(*c) for c in cs]), name) for hw, cs, name in roads_ll]
    roads_tree = STRtree([r[1] for r in roads])
    clip = Polygon([G(BBOX[1], BBOX[0]), G(BBOX[3], BBOX[0]), G(BBOX[3], BBOX[2]), G(BBOX[1], BBOX[2])])
    LANDMARK_SKIP = set(os.environ.get("SKIP_IDS", "w29881867").split(","))  # Holy Trinity Cathedral -> hand-modelled
    feats = [f for f in F if f["kind"] in ("building", "part") and f["geom"]["type"] == "Polygon"]
    polys = []
    for f in feats:
        rings = f["geom"]["coordinates"]
        try:
            pg = Polygon([G(*c) for c in rings[0]], [[G(*c) for c in r] for r in rings[1:]])
        except Exception: continue
        if not pg.is_valid: pg = pg.buffer(0)
        if pg.geom_type != "Polygon" or pg.area < 12: continue
        if not clip.contains(pg.centroid): continue
        polys.append((f, pg))
    # building:part replaces its parent outline
    part_polys = [(f, pg) for f, pg in polys if f["kind"] == "part"]
    ptree = STRtree([pg for f, pg in part_polys]) if part_polys else None
    blds = []
    for f, pg in polys:
        if f["id"] in LANDMARK_SKIP: continue
        if f["kind"] == "building" and ptree is not None:
            hits = [part_polys[i] for i in ptree.query(pg) if pg.contains(part_polys[i][1].representative_point())]
            if sum(p.area for _, p in hits) > 0.5 * pg.area: continue
        b = Bld(); b.id = f["id"]; b.tags = f["tags"]
        pg = pg.simplify(0.25, preserve_topology=True)
        if pg.geom_type != "Polygon" or pg.area < 12: continue
        b.poly = pg
        b.outer = ring_ccw(list(pg.exterior.coords))
        b.holes = [ring_ccw(list(r.coords))[::-1] for r in pg.interiors if Polygon(r).area > 9]
        b.hipped = f["tags"].get("roof:shape") in ("hipped", "gabled", "pyramidal") and f["tags"].get("roof:shape") != "pyramidal" or (f["tags"].get("roof:material") == "roof_tiles")
        b.rshape = f["tags"].get("roof:shape")
        blds.append(b)
    others = [(b.id, b.poly) for b in blds]
    otree = STRtree([o[1] for o in others])
    for b in blds:
        setup_building(b)
        plan_building(b, otree, others, roads_tree, roads)
    print("buildings", len(blds), {s: sum(1 for b in blds if b.style == s) for s in ("modern", "old", "tower")})
    # DSM for AO (0.5 m) over the pilot
    import shapely
    from shapely import contains_xy
    x0, z0, x1, z1 = clip.bounds; res = 0.5
    org = (x0 - 60, z0 - 60)
    W = int((x1 - x0 + 120) / res); Hh = int((z1 - z0 + 120) / res)
    dsm = np.zeros((Hh, W), np.float32)
    gx = org[0] + (np.arange(W) + 0.5) * res
    for b in blds:
        bx0, bz0, bx1, bz1 = b.poly.bounds
        i0 = max(0, int((bx0 - org[0]) / res)); i1 = min(W, int((bx1 - org[0]) / res) + 1)
        j0 = max(0, int((bz0 - org[1]) / res)); j1 = min(Hh, int((bz1 - org[1]) / res) + 1)
        if i1 <= i0 or j1 <= j0: continue
        xx, zz = np.meshgrid(gx[i0:i1], org[1] + (np.arange(j0, j1) + 0.5) * res)
        m = contains_xy(b.poly, xx, zz)
        top = b.H + b.parapet + (2.5 if b.hipped else 0)
        sub = dsm[j0:j1, i0:i1]; sub[m] = np.maximum(sub[m], top)
    extra_meshes = load_landmarks(G, dsm, org, res)
    # tiles
    tiles = {}
    for b in blds:
        c = b.poly.centroid
        lon = lon_c + c.x / (MPD * math.cos(math.radians(lat_c))); lat = lat_c + c.y / MPD
        b.lat, b.lon = lat, lon
        tiles.setdefault(tile_of(lat, lon), []).append(b)
    for lm in extra_meshes:
        tiles.setdefault(tile_of(lm["lat"], lm["lon"]), [])
    os.makedirs(OUT, exist_ok=True)
    index = dict(v=1, z=Z, bbox=BBOX, layers=LAYERS, tiles=[], lod_m=[0, 450, 1400, 3200],
                 attribution="Building geometry modelled with reference to OpenStreetMap contributors (ODbL)")
    tot = 0
    for (tx, ty), bl in sorted(tiles.items()):
        tlat, tlon = tile_center(tx, ty)
        tc = G(tlon, tlat)
        ent = dict(x=tx, y=ty, lat=tlat, lon=tlon, n=len(bl), f={})
        for lod in (0, 1, 2):
            mesh = Mesh(); btab = []
            for bi, b in enumerate(bl):
                mesh.bid = bi
                n0 = mesh.n
                gen_building(mesh, b, lod)
                c = b.poly.centroid
                btab.append([round(c.x - tc[0], 2), round(c.y - tc[1], 2), round(b.min_h * 0, 2)])
            for lm in extra_meshes:
                if tile_of(lm["lat"], lm["lon"]) != (tx, ty): continue
                mesh.bid = len(btab)
                lm["emit"](mesh, lod, tc)
                btab.append([round(lm["ax"] - tc[0], 2), round(lm["az"] - tc[1], 2), 0.0])
            if mesh.n == 0: continue
            P, Nn, U, M, A, Wn, B, I = mesh.arrays()
            # vertices are in global-local metres; bake AO there, then make them tile-relative
            A = bake_ao(P, Nn, A, dsm, org, res)
            P = P - np.array([tc[0], 0, tc[1]])
            fn = f"{tx}_{ty}_l{lod}.ebt"
            raw, gz = pack(f"{OUT}/{fn}", (P, Nn, U, M, A, Wn, B, I), btab, [tlat, tlon], dict(tile=[Z, tx, ty], lod=lod))
            ent["f"][str(lod)] = dict(file=fn, bytes=gz, tris=int(len(I) // 3), verts=int(len(P)))
            tot += gz
            print(f"tile {tx},{ty} lod{lod}: {len(bl)} bld, {len(I)//3} tris, {len(P)} v, {gz/1e6:.2f} MB gz")
        r = max([b.poly.hausdorff_distance(b.poly.centroid) for b in bl] + [60])
        ent["rad"] = round(min(400, 230 + r), 1)
        index["tiles"].append(ent)
    index["bytes"] = tot
    json.dump(index, open(f"{OUT}/index.json", "w"), indent=1)
    print("total MB", tot / 1e6)

def load_landmarks(G, dsm, org, res):
    """hand-modelled landmarks exported from Blender (gen/landmarks/*.json + .bin)"""
    out = []
    import glob as _g
    for jf in sorted(_g.glob(os.path.join(os.path.dirname(os.path.abspath(__file__)), "landmarks", "*.json"))):
        meta = json.load(open(jf))
        data = np.load(jf.replace(".json", ".npz"))
        ax, az = G(meta["lon"], meta["lat"])
        rot = math.radians(meta.get("rot_deg", 0))
        def emit(mesh, lod, tc, data=data, meta=meta, ax=ax, az=az, rot=rot):
            key = "l%d" % min(lod, meta.get("max_lod", 2))
            P = data[key + "_P"]; Nn = data[key + "_N"]; U = data[key + "_U"]; M = data[key + "_M"]; I = data[key + "_I"]
            ca, sa = math.cos(rot), math.sin(rot)
            x = P[:, 0] * ca - P[:, 2] * sa + ax; z = P[:, 0] * sa + P[:, 2] * ca + az
            nx = Nn[:, 0] * ca - Nn[:, 2] * sa; nz = Nn[:, 0] * sa + Nn[:, 2] * ca
            b0 = mesh.n
            for k in range(len(P)):
                mesh.P.append((x[k], P[k, 1], z[k])); mesh.N.append((nx[k], Nn[k, 1], nz[k])); mesh.U.append(tuple(U[k])); mesh.M.append(int(M[k])); mesh.A.append(1.0)
                mesh.W.append(int(data[key + "_W"][k]) if key + "_W" in data else 0); mesh.B.append(mesh.bid)
            mesh.n += len(P)
            mesh.I += (I + b0).tolist()
        out.append(dict(lat=meta["lat"], lon=meta["lon"], ax=ax, az=az, emit=emit, name=meta["name"]))
        # landmark footprint into the DSM
        r = meta.get("radius", 15); top = meta.get("top", 20)
        ii = np.arange(dsm.shape[1]); jj = np.arange(dsm.shape[0])
        X, Zg = np.meshgrid(org[0] + (ii + 0.5) * res, org[1] + (jj + 0.5) * res)
        m = (X - ax) ** 2 + (Zg - az) ** 2 < r * r
        dsm[m] = np.maximum(dsm[m], top * 0.6)
    return out

if __name__ == "__main__":
    main()
