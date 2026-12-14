# Procedural, tileable PBR layers for the Enoch building system (made from zero, numpy only).
# Each layer: A = albedo RGB + roughness (alpha), B = normal XY + metal (B) + height (alpha).
import numpy as np, os, sys
from PIL import Image

S = int(sys.argv[1]) if len(sys.argv) > 1 else 1024
OUT = sys.argv[2] if len(sys.argv) > 2 else "/workspace/work/enoch/bld/tex"
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(7)

def pnoise(s, beta, seed):
    """tileable fractal noise: white noise filtered by 1/f^beta, normalised to 0..1"""
    r = np.random.default_rng(seed)
    w = r.standard_normal((s, s))
    f = np.fft.fft2(w)
    fy = np.fft.fftfreq(s)[:, None]; fx = np.fft.fftfreq(s)[None, :]
    k = np.sqrt(fx * fx + fy * fy); k[0, 0] = 1
    n = np.real(np.fft.ifft2(f / k ** beta))
    n -= n.min(); n /= n.max()
    return n

def blur_wrap(a, rad):
    f = np.fft.fft2(a)
    s = a.shape[0]
    fy = np.fft.fftfreq(s)[:, None]; fx = np.fft.fftfreq(a.shape[1])[None, :]
    g = np.exp(-(fx * fx + fy * fy) * (2 * np.pi * rad) ** 2 / 2)
    return np.real(np.fft.ifft2(f * g))

def normal_from_h(h, strength):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * strength
    n = np.stack([-dx, dy, np.ones_like(h)], -1)  # +y up in texture space (OpenGL convention, v grows upward)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n

def save(name, alb, rough, h, nstr, metal=None):
    alb = np.clip(alb, 0, 1); rough = np.clip(rough, 0, 1)
    h = (h - h.min()) / max(1e-6, h.max() - h.min())
    n = normal_from_h(h, nstr)
    m = np.zeros_like(h) if metal is None else np.clip(metal, 0, 1)
    A = np.dstack([alb ** (1 / 2.2), 0.5 + 0.5 * rough])  # alpha kept >= 0.5: canvas readback premultiplies  # albedo stored sRGB
    B = np.dstack([n[..., 0] * 0.5 + 0.5, n[..., 1] * 0.5 + 0.5, m, 0.5 + 0.5 * h])
    # texture rows go top->bottom; flip so v=0 is the bottom (matches facade uv with v up)
    Image.fromarray((np.flipud(A) * 255 + 0.5).astype(np.uint8), "RGBA").save(f"{OUT}/{name}_a.png")
    Image.fromarray((np.flipud(B) * 255 + 0.5).astype(np.uint8), "RGBA").save(f"{OUT}/{name}_n.png")
    print(name, alb.mean(axis=(0, 1)).round(3), rough.mean().round(3))

yy, xx = np.mgrid[0:S, 0:S] / S  # 0..1, y up after flip handled at save (we build in "v up" space: row 0 = v 0)

def courses(period_m, hmin, hmax, lmin, lmax, seed, margin=0.0):
    """ashlar layout over a period_m x period_m square: returns block id, local coords, edge distance (m)"""
    r = np.random.default_rng(seed)
    rows = []
    y = 0.0
    while y < period_m - hmin * 0.5:
        hh = r.uniform(hmin, hmax)
        if period_m - (y + hh) < hmin: hh = period_m - y
        rows.append((y, y + hh)); y += hh
    bid = np.zeros((S, S), np.int32); ed = np.full((S, S), 9.0); bu = np.zeros((S, S)); bv = np.zeros((S, S))
    vm = yy * period_m; um = xx * period_m
    k = 0
    for (y0, y1) in rows:
        sel = (vm >= y0) & (vm < y1)
        xs = [0.0]; x = r.uniform(0, lmax)
        off = x
        cuts = []
        x = off
        while x < off + period_m:
            cuts.append(x % period_m); x += r.uniform(lmin, lmax)
        cuts = sorted(cuts)
        if (cuts[0] + period_m - cuts[-1]) < lmin * 0.6 and len(cuts) > 2: cuts = cuts[:-1]
        u = um[sel]; v = vm[sel]
        # block index for each pixel in this row (wrapping)
        idx = np.searchsorted(cuts, u, side="right") - 1  # -1 => wraps to last
        idx = np.where(idx < 0, len(cuts) - 1, idx)
        left = np.array(cuts)[idx]; right = np.array(cuts + [cuts[0] + period_m])[idx + 1]
        ul = np.where(u >= left, u - left, u + period_m - left)
        w = np.where(right > left, right - left, right + period_m - left)
        d = np.minimum.reduce([ul, w - ul, v - y0, y1 - v])
        bid[sel] = k * 1000 + idx; ed[sel] = d; bu[sel] = ul; bv[sel] = v - y0
        k += 1
    return bid, ed, bu, bv

def hashv(a, s=0.0):
    x = np.sin(a * 12.9898 + s * 78.233) * 43758.5453
    return x - np.floor(x)

# ---------- 0 ASHLAR (Jerusalem limestone, house walls, 4 m period) ----------
def ashlar(name, period, hmin, hmax, lmin, lmax, base, var, seed, herod=False, dark=0.0):
    bid, ed, bu, bv = courses(period, hmin, hmax, lmin, lmax, seed)
    hb = hashv(bid.astype(float), seed)
    hb2 = hashv(bid.astype(float) + 3.3, seed)
    joint = 0.006 + 0.004 * hb2
    j = np.clip(ed / joint, 0, 1)
    edge = np.clip(ed / 0.025, 0, 1) ** 0.6  # chamfered arrises
    n1 = pnoise(S, 1.6, seed + 1); n2 = pnoise(S, 1.0, seed + 2); n3 = pnoise(S, 2.2, seed + 3)
    # chisel combing ("taltish"): fine diagonal grooves, per-block orientation
    ang = (hb * 2 - 1) * 0.6 + 0.8
    pr = (xx * period * np.cos(ang) + yy * period * np.sin(ang)) * 2 * np.pi / 0.012
    comb = 0.5 + 0.5 * np.sin(pr + n2 * 6)
    h = edge * (0.85 + 0.1 * hb) + 0.04 * comb * edge + 0.12 * (n2 - 0.5) + 0.05 * (n3 - 0.5)
    if herod:  # drafted margins with a raised, rough boss
        boss = np.clip((ed - 0.07) / 0.02, 0, 1)
        h = h + 0.18 * boss + 0.1 * boss * (n3 - 0.5)
    pit = (n3 > 0.82) * 0.25
    h = h - pit * edge
    h = h * j
    tone = np.array(base)[None, None, :] * (1 + var * (hb[..., None] - 0.5) * 2)
    tone = tone * (1 + 0.10 * (n1[..., None] - 0.5) * 2)
    warm = hashv(bid.astype(float) + 7.7, seed)[..., None]
    tone = tone + np.array([0.05, 0.02, -0.04]) * (warm - 0.5)  # honey vs pale blocks
    # weathering: grey-dark streaks under joints and towards the bottom of the period
    streak = blur_wrap((pnoise(S, 0.6, seed + 5) > 0.7).astype(float), 3) * (pnoise(S, 1.8, seed + 6))
    grime = np.clip(0.18 * streak + dark * (1 - n1) * 0.4, 0, 0.5)[..., None]
    tone = tone * (1 - grime * np.array([0.9, 0.95, 1.0]))
    mortar = np.array([0.66, 0.63, 0.57])
    alb = tone * j[..., None] + mortar[None, None, :] * (1 - j[..., None]) * (0.9 + 0.2 * n2[..., None])
    alb = alb * (0.92 + 0.08 * edge[..., None])
    rough = 0.82 + 0.1 * (n2 - 0.5) + 0.08 * (1 - j)
    save(name, alb, rough, h, S / period * 0.05 * 0.6)

ashlar("ashlar", 4.0, 0.28, 0.52, 0.45, 1.25, [0.80, 0.73, 0.60], 0.10, 11)
ashlar("ashlar_big", 6.0, 0.75, 1.15, 0.9, 2.8, [0.74, 0.67, 0.54], 0.12, 23, herod=True, dark=0.45)

# ---------- ROOF: concrete/plaster flat roof, 8 m period ----------
n1 = pnoise(S, 1.4, 31); n2 = pnoise(S, 0.9, 32); n3 = pnoise(S, 2.4, 33)
cr = np.abs(blur_wrap(pnoise(S, 1.2, 34) - 0.5, 0.6)); cracks = np.clip(1 - cr / 0.012, 0, 1) * (pnoise(S, 1.5, 35) > 0.55)
patch = (pnoise(S, 2.0, 36) > 0.62).astype(float)
alb = np.array([0.72, 0.69, 0.64])[None, None] * (0.85 + 0.25 * n1[..., None]) * (1 - 0.35 * cracks[..., None])
alb = alb * (1 - 0.12 * patch[..., None]) + 0.05 * patch[..., None] * np.array([0.1, 0.08, 0.05])
stain = blur_wrap((n2 > 0.72).astype(float), 6)
alb = alb * (1 - 0.25 * stain[..., None] * np.array([0.8, 0.85, 1.0]))
save("roof", alb, 0.9 + 0.05 * n3, 0.2 * n3 + 0.4 * n1 - 0.3 * cracks + 0.15 * patch, S / 8 * 0.02)

# ---------- PAVING: polished limestone slabs, 4 m period ----------
bid, ed, bu, bv = courses(4.0, 0.45, 0.75, 0.6, 1.4, 41)
hb = hashv(bid.astype(float), 4)
n1 = pnoise(S, 1.5, 42); n2 = pnoise(S, 2.3, 43)
j = np.clip(ed / 0.008, 0, 1)
alb = np.array([0.74, 0.70, 0.62])[None, None] * (0.85 + 0.2 * hb[..., None]) * (0.9 + 0.15 * n1[..., None])
alb = alb * j[..., None] + (1 - j[..., None]) * np.array([0.35, 0.33, 0.3])
worn = blur_wrap(n2, 2)
save("paving", alb, 0.55 + 0.25 * worn + 0.2 * (1 - j), j * (0.9 + 0.05 * n2) + 0.03 * hb, S / 4 * 0.05)

# ---------- DOME LEAD: lead sheets with standing seams along v, 2 m period ----------
u = xx * 2.0; v = yy * 2.0
seam = np.exp(-((u % 0.5) - 0.25) ** 2 / 0.00004 * 0) * 0
d = np.abs(((u + 0.25) % 0.5) - 0.25)
seam = np.clip(1 - d / 0.02, 0, 1)
lap = np.clip(1 - np.abs(((v + 0.5) % 1.0) - 0.5) / 0.01, 0, 1) * 0.5
n1 = pnoise(S, 1.4, 51); n2 = pnoise(S, 2.0, 52)
sheet = hashv(np.floor(u / 0.5) * 7 + np.floor(v / 1.0) * 13, 5)
alb = np.array([0.50, 0.52, 0.54])[None, None] * (0.85 + 0.15 * sheet[..., None] + 0.12 * n1[..., None])
alb = alb + np.array([0.06, 0.06, 0.07]) * (n2[..., None] > 0.75)  # white lead oxide bloom
save("dome_lead", alb, 0.55 + 0.2 * n1, 0.6 * seam + 0.2 * lap + 0.05 * n2, S / 2 * 0.03, metal=0.6 + 0.2 * sheet)

# ---------- GOLD: anodised gold plates (Dome of the Rock), 2 m period ----------
d2 = np.minimum(np.abs(((u + 0.25) % 0.5) - 0.25), np.abs(((v + 0.35) % 0.7) - 0.35))
rib = np.clip(1 - d2 / 0.012, 0, 1)
pl = hashv(np.floor(u / 0.5) * 3 + np.floor(v / 0.7) * 11, 9)
alb = np.array([1.0, 0.77, 0.34])[None, None] * (0.86 + 0.14 * pl[..., None]) * (0.95 + 0.05 * n1[..., None])
save("gold", alb, 0.22 + 0.12 * pl + 0.1 * rib, 0.4 * (1 - rib) + 0.04 * n2, S / 2 * 0.03, metal=np.full((S, S), 1.0))

# ---------- TILES: Ottoman/Persian tilework (blue, turquoise, white), 1.2 m period ----------
P = 1.2; u = xx * P; v = yy * P
cell = 0.2
cu = (u % cell) / cell - 0.5; cv = (v % cell) / cell - 0.5
ci = np.floor(u / cell); cj = np.floor(v / cell)
r = np.sqrt(cu ** 2 + cv ** 2)
star = np.cos(np.arctan2(cv, cu) * 8) * 0.08 + 0.32
flower = (r < star).astype(float)
ring = ((r > 0.36) & (r < 0.42)).astype(float)
diag = (np.abs(np.abs(cu) - np.abs(cv)) < 0.035).astype(float) * (r > 0.42)
grout = (np.minimum(np.abs(cu), np.abs(cv)) > 0.485).astype(float) * 0 + (np.maximum(np.abs(cu), np.abs(cv)) > 0.485).astype(float)
base = np.array([0.08, 0.22, 0.55])
alb = np.zeros((S, S, 3)) + base
alb = np.where(ring[..., None] > 0, np.array([0.1, 0.55, 0.62]), alb)
alb = np.where(flower[..., None] > 0, np.array([0.92, 0.9, 0.82]), alb)
alb = np.where(((r < 0.12) * flower)[..., None] > 0, np.array([0.95, 0.75, 0.2]), alb)
alb = np.where(diag[..., None] > 0, np.array([0.05, 0.4, 0.3]), alb)
alb = np.where(grout[..., None] > 0, np.array([0.7, 0.7, 0.66]), alb)
nn = pnoise(S, 1.3, 61)
alb = alb * (0.9 + 0.15 * nn[..., None])
save("tiles", alb, 0.25 + 0.5 * grout + 0.05 * nn, 1 - grout * 0.6 + 0.03 * nn, S / P * 0.004)

# ---------- MARBLE: veined panels, 3 m period ----------
P = 3.0; u = xx * P; v = yy * P
pu = (u % 1.0); pv = (v % 1.5)
fr = np.minimum.reduce([pu, 1 - pu, pv, 1.5 - pv])
frame = (fr < 0.06).astype(float)
w = pnoise(S, 1.2, 71)
vein = np.abs(np.sin((u * 3 + v * 1.3 + w * 7) * 2.2)) ** 0.15
alb = np.array([0.86, 0.85, 0.82])[None, None] * (0.75 + 0.25 * vein[..., None])
alb = np.where(frame[..., None] > 0, np.array([0.62, 0.6, 0.57]), alb)
save("marble", alb, 0.3 + 0.2 * frame, 1 - 0.3 * frame + 0.02 * w, S / P * 0.01)

# ---------- DOOR: painted wooden door with planks and studs, uv 0..1 ----------
u = xx; v = yy
pl = np.abs(((u * 6) % 1) - 0.5) > 0.47
fr = (np.minimum.reduce([u, 1 - u, v, 1 - v]) < 0.06)
studs = ((((u * 6) % 1 - 0.5) ** 2 + (((v * 9) % 1) - 0.5) ** 2) < 0.012) * (((u * 6) % 1) > 0) 
grain = pnoise(S, 1.2, 81)
col = np.array([0.18, 0.33, 0.28])  # tinted per instance in shader; this is the neutral-green paint
alb = col[None, None] * (0.8 + 0.3 * grain[..., None]) * (1 - 0.4 * pl[..., None]) * (1 - 0.3 * fr[..., None])
alb = np.where(studs[..., None], np.array([0.25, 0.22, 0.18]), alb)
chip = (pnoise(S, 1.8, 82) > 0.8)
alb = np.where(chip[..., None], np.array([0.42, 0.33, 0.24]), alb)
save("door", alb, 0.7 + 0.2 * grain, 0.5 - 0.3 * pl + 0.2 * fr + 0.3 * studs + 0.05 * grain, S * 0.004, metal=studs * 0.6)

# ---------- SHUTTER: rolled/painted steel shop shutter, uv 0..1 ----------
cor = 0.5 + 0.5 * np.sin(v * 2 * np.pi * 28)
grime = pnoise(S, 1.6, 91)
alb = np.array([0.22, 0.36, 0.30])[None, None] * (0.8 + 0.25 * cor[..., None]) * (0.75 + 0.35 * grime[..., None])
rust = (pnoise(S, 2.0, 92) > 0.78)
alb = np.where(rust[..., None], np.array([0.35, 0.2, 0.12]), alb)
save("shutter", alb, 0.55 + 0.2 * grime, cor, S * 0.003, metal=np.full((S, S), 0.5))

# ---------- WINDOW: dark glass, frame, mullions and a wrought-iron grille, uv 0..1 ----------
f1 = np.minimum.reduce([u, 1 - u, v, 1 - v])
frame = f1 < 0.07
mull = (np.abs(u - 0.5) < 0.025) | (np.abs(v - 0.62) < 0.02)
gu = np.abs(((u * 5) % 1) - 0.5) > 0.45; gv = np.abs(((v * 7) % 1) - 0.5) > 0.46
grille = (gu | gv) & ~frame & (v < 0.0)
refl = pnoise(S, 0.8, 101)
glass = np.array([0.05, 0.065, 0.075])[None, None] * (0.7 + 0.8 * refl[..., None]) + 0.06 * v[..., None]
alb = glass
alb = np.where(frame[..., None] | mull[..., None], np.array([0.70, 0.70, 0.68]), alb)
alb = np.where(grille[..., None], np.array([0.06, 0.06, 0.06]), alb)
rough = np.where(frame | mull | grille, 0.6, 0.08)
h = 0.2 + 0.5 * (frame | mull) + 0.8 * grille
met = np.where(grille, 0.7, np.where(frame | mull, 0.0, 0.2))
# alpha of the normal map's metal channel doubles as "pane" mask for night glow: pane = not frame/mull/grille
save("window", alb, rough, h, S * 0.004, metal=met)

# ---------- METAL: tanks, vents, corrugated, 1 m period ----------
u = xx; v = yy
cor = 0.5 + 0.5 * np.sin(v * 2 * np.pi * 12)
gr = pnoise(S, 1.5, 111)
alb = np.array([0.18, 0.18, 0.19])[None, None] * (0.8 + 0.3 * gr[..., None])
save("metal", alb, 0.45 + 0.2 * gr, cor * 0.6 + 0.1 * gr, S * 0.004, metal=np.full((S, S), 0.3))

# ---------- PLASTER: whitewashed lime plaster (small roof domes, stairhouses), 4 m period ----------
n1 = pnoise(S, 1.5, 121); n2 = pnoise(S, 0.8, 122); n3 = pnoise(S, 2.3, 123)
alb = np.array([0.84, 0.82, 0.78])[None, None] * (0.86 + 0.18 * n1[..., None])
alb = alb * (1 - 0.3 * blur_wrap((n2 > 0.7).astype(float), 5)[..., None] * np.array([0.7, 0.75, 0.85]))
save("plaster", alb, 0.88 + 0.06 * n3, 0.5 * n1 + 0.2 * n3, S / 4 * 0.02)

# ---------- SOLAR: rooftop solar water heater collector, uv 0..1 ----------
cellg = (np.abs(((u * 8) % 1) - 0.5) > 0.47) | (np.abs(((v * 2) % 1) - 0.5) > 0.48)
frame = np.minimum.reduce([u, 1 - u, v, 1 - v]) < 0.04
alb = np.where(cellg[..., None] | frame[..., None], np.array([0.6, 0.6, 0.62]), np.array([0.04, 0.07, 0.12]) * (0.8 + 0.4 * refl[..., None]))
save("solar", alb, np.where(cellg | frame, 0.5, 0.12), 0.3 + 0.5 * frame + 0.2 * cellg, S * 0.003, metal=np.where(cellg | frame, 0.8, 0.1))

# ================= modern West Jerusalem layers =================
yy, xx = np.mgrid[0:S, 0:S] / S
# STONE: modern sawn Jerusalem-stone cladding, "tobze" rough-hewn faces, regular courses, 3 m period
def tobze(name, seed, base):
    bid, ed, bu, bv = courses(3.0, 0.24, 0.36, 0.45, 0.85, seed)
    hb = hashv(bid.astype(float), seed); hb2 = hashv(bid.astype(float) + 5.1, seed)
    j = np.clip(ed / 0.006, 0, 1)
    bump = pnoise(S, 1.3, seed + 1)
    bumpb = blur_wrap(pnoise(S, 2.0, seed + 2), 1.5)
    face = np.clip(ed / 0.03, 0, 1) ** 0.5
    h = j * (0.55 + 0.25 * face + 0.35 * (bump - 0.5) * face + 0.15 * (bumpb - 0.5))
    n1 = pnoise(S, 1.6, seed + 3)
    tone = np.array(base)[None, None] * (0.9 + 0.2 * hb[..., None])
    tone = tone + np.array([0.04, 0.015, -0.03]) * (hb2[..., None] - 0.5) * 2
    tone = tone * (0.88 + 0.22 * h[..., None])  # cavities darker (dust)
    dirt = blur_wrap((pnoise(S, 0.7, seed + 4) > 0.72).astype(float), 4) * 0.12
    tone = tone * (1 - dirt[..., None])
    mortar = np.array([0.62, 0.6, 0.55])
    alb = tone * j[..., None] + mortar * (1 - j[..., None])
    save(name, alb, 0.86 + 0.08 * (n1 - 0.5), h, S / 3 * 0.045)
tobze("stone", 201, [0.84, 0.78, 0.66])

# ROOF TILES: red clay Marseille tiles, 2 m period (u across slope, v down slope)
P = 2.0; u = xx * P; v = yy * P
tw, tl = 0.22, 0.34
cu = (u % tw) / tw; cv = (v % tl) / tl
row = np.floor(v / tl); col = np.floor(u / tw)
prof = np.sin(cu * np.pi) ** 0.7
lap = np.clip((cv - 0.0) / 0.12, 0, 1)
h = prof * 0.7 + 0.3 * lap
ht = hashv(row * 31 + col * 7, 3)
n1 = pnoise(S, 1.4, 211)
alb = np.array([0.62, 0.27, 0.16])[None, None] * (0.75 + 0.35 * ht[..., None]) * (0.75 + 0.35 * h[..., None])
alb = alb * (1 - 0.25 * blur_wrap((n1 > 0.7).astype(float), 3)[..., None])
save("roof_tiles", alb, 0.75 + 0.1 * n1, h, S / P * 0.012)

# DOME GREEN: painted standing-seam metal (Russian domes), 2 m period
d = np.abs(((xx * 2 + 0.2) % 0.4) - 0.2); seam = np.clip(1 - d / 0.015, 0, 1)
n1 = pnoise(S, 1.4, 221); sheet = hashv(np.floor(xx * 2 / 0.4) * 7 + np.floor(yy * 2 / 1.0) * 13, 8)
alb = np.array([0.16, 0.42, 0.30])[None, None] * (0.85 + 0.15 * sheet[..., None] + 0.1 * n1[..., None])
save("dome_green", alb, 0.4 + 0.15 * n1, 0.6 * seam + 0.05 * n1, S / 2 * 0.03, metal=np.full((S, S), 0.35))

# ROLLER SHUTTER ("trisim"): light aluminium slats, uv 0..1
sl = 0.5 + 0.5 * np.sin(yy * 2 * np.pi * 26)
g = pnoise(S, 1.6, 231)
alb = np.array([0.74, 0.72, 0.66])[None, None] * (0.8 + 0.2 * sl[..., None]) * (0.9 + 0.12 * g[..., None])
save("trisim", alb, 0.5 + 0.1 * g, sl, S * 0.002, metal=np.full((S, S), 0.4))

# SHOPFRONT: glass storefront with aluminium mullions, dark interior with lit-shelf hints, uv 0..1
u = xx; v = yy
fr = np.minimum.reduce([u, 1 - u, v, 1 - v]) < 0.03
mull = (np.abs(((u * 3) % 1) - 0.5) > 0.485) | (np.abs(v - 0.8) < 0.012)
inter = pnoise(S, 1.0, 241)
shelves = (np.abs(((v * 6) % 1) - 0.5) > 0.46) * (v < 0.75)
alb = np.array([0.07, 0.075, 0.08])[None, None] * (0.6 + 1.2 * inter[..., None]) + 0.05 * shelves[..., None]
alb = np.where((fr | mull)[..., None], np.array([0.55, 0.56, 0.57]), alb)
save("shopfront", alb, np.where(fr | mull, 0.4, 0.06), 0.2 + 0.6 * (fr | mull), S * 0.003, metal=np.where(fr | mull, 0.8, 0.15))

# RAILING: painted steel balustrade, coverage mask in the height channel (alpha-tested), 1 m period
u = xx; v = yy
bars = np.abs(((u * 9) % 1) - 0.5) > 0.40
rails = (v > 0.92) | (np.abs(v - 0.08) < 0.03)
cov = (bars | rails).astype(float)
alb = np.zeros((S, S, 3)) + np.array([0.12, 0.12, 0.12])
save("railing", alb, np.full((S, S), 0.5), cov, S * 0.001, metal=np.full((S, S), 0.6))

# AWNING: striped canvas, 1 m period
st = (np.floor(xx * 6) % 2)
n1 = pnoise(S, 1.3, 251)
alb = np.where(st[..., None] > 0, np.array([0.72, 0.70, 0.64]), np.array([0.45, 0.12, 0.10])) * (0.85 + 0.2 * n1[..., None])
save("awning", alb, 0.9 + 0.05 * n1, 0.3 * n1, S * 0.002)

# AC UNIT front: white casing with round fan grille, uv 0..1
cx, cy = u - 0.62, v - 0.5
rr = np.sqrt((cx * 1.6) ** 2 + cy ** 2)
fan = rr < 0.34
gr = fan & (np.abs(((rr * 30) % 1) - 0.5) > 0.3)
alb = np.where(fan[..., None], np.array([0.15, 0.15, 0.15]), np.array([0.78, 0.78, 0.75]))
alb = np.where(gr[..., None], np.array([0.5, 0.5, 0.5]), alb)
save("ac", alb, np.full((S, S), 0.5), 1 - fan * 0.6 + 0.2 * gr, S * 0.002)

# CURTAIN GLASS for towers: reflective blue-grey glazing with mullions, 1.5 m x 3.5 m period -> stored as 3 m x 3.5 m
u = xx * 3.0; v = yy * 3.5
mu = np.abs(((u + 0.75) % 1.5) - 0.75) < 0.04
mv = np.abs(((v + 1.75) % 3.5) - 1.75) < 0.05
spand = (v % 3.5) < 0.9
pane = hashv(np.floor(u / 1.5) * 3 + np.floor(v / 3.5) * 17, 4)
alb = np.array([0.10, 0.14, 0.17])[None, None] * (0.75 + 0.5 * pane[..., None])
alb = np.where(spand[..., None], np.array([0.25, 0.27, 0.28]), alb)
alb = np.where((mu | mv)[..., None], np.array([0.5, 0.5, 0.5]), alb)
save("curtain", alb, np.where(mu | mv | spand, 0.4, 0.05), 0.2 + 0.6 * (mu | mv) + 0.3 * spand, S * 0.002, metal=np.where(mu | mv, 0.8, 0.3))
