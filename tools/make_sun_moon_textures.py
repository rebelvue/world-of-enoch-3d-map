# Procedural 4K Sun and Moon textures, generated in-house (no NASA or third-party data).
# Moon: 4096x2048 equirectangular, seamless in longitude. Sun: 4096x4096 disc face.
import numpy as np
from PIL import Image, ImageFilter

rng = np.random.default_rng(72)

def vnoise(w, h, cells_x, cells_y, wrap_x=True):
    lat = rng.random((cells_y + 1, cells_x + 1)).astype(np.float32)
    if wrap_x: lat[:, -1] = lat[:, 0]
    xs = np.linspace(0, cells_x, w, endpoint=False); ys = np.linspace(0, cells_y, h, endpoint=False)
    x0 = np.floor(xs).astype(int); y0 = np.floor(ys).astype(int)
    fx = (xs - x0)[None, :]; fy = (ys - y0)[:, None]
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy)
    a = lat[np.ix_(y0, x0)]; b = lat[np.ix_(y0, x0 + 1)]; c = lat[np.ix_(y0 + 1, x0)]; d = lat[np.ix_(y0 + 1, x0 + 1)]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy

def fbm(w, h, base, octaves, wrap_x=True):
    out = np.zeros((h, w), np.float32); amp, tot = 1.0, 0.0
    for o in range(octaves):
        cx = base * (2 ** o); cy = max(2, cx * h // w)
        out += amp * vnoise(w, h, cx, cy, wrap_x); tot += amp; amp *= 0.55
    return out / tot

# ---- Moon ----
W, H = 4096, 2048
maria = fbm(W, H, 6, 5)
detail = fbm(W, H, 24, 7)
fine = fbm(W, H, 192, 4)
alb = 0.66 + 0.34 * (detail - 0.5) + 0.16 * (fine - 0.5)
dark = np.clip((maria - 0.52) * 3.2, 0, 1) ** 1.4          # basalt plains
alb *= 1 - 0.42 * dark
img = np.repeat(alb[:, :, None], 3, 2)
img[:, :, 0] *= 1.0; img[:, :, 1] *= 0.985; img[:, :, 2] *= 0.95
img *= 1 - 0.10 * dark[:, :, None] * np.array([0.2, 0.4, 1.0])  # maria slightly blue-grey

# craters: rim highlight + bowl shadow, wrapped in x, denser away from maria
for _ in range(5200):
    cx, cy = rng.random() * W, np.arccos(rng.uniform(-1, 1)) / np.pi * H
    r = float(np.exp(rng.normal(np.log(14), 0.95)))
    r = min(max(r, 2.5), 150)
    if rng.random() < dark[int(cy) % H, int(cx) % W] * 0.75: continue
    x0, x1 = int(cx - r * 1.6), int(cx + r * 1.6); y0, y1 = int(cy - r * 1.6), int(cy + r * 1.6)
    yy, xx = np.mgrid[y0:y1, x0:x1]
    d = np.sqrt((xx - cx) ** 2 + ((yy - cy) * 1.0) ** 2) / r
    bowl = -0.20 * np.clip(1 - d ** 2, 0, 1)
    rim = 0.30 * np.exp(-((d - 1.0) ** 2) / 0.02)
    ejecta = 0.10 * np.exp(-np.clip(d - 1, 0, None) * 1.8) * (d > 1)
    shade = 1 + bowl + rim + ejecta
    ys = np.clip(yy, 0, H - 1); xs = xx % W
    img[ys, xs] *= shade[:, :, None]
# a few big ray craters
for _ in range(26):
    cx, cy = rng.random() * W, rng.uniform(0.18, 0.82) * H
    r = rng.uniform(10, 34)
    x0, x1 = int(cx - r * 9), int(cx + r * 9); y0, y1 = int(cy - r * 9), int(cy + r * 9)
    yy, xx = np.mgrid[y0:y1, x0:x1]
    d = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / r
    ang = np.arctan2(yy - cy, xx - cx)
    rays = np.clip(np.sin(ang * rng.integers(7, 15) + rng.random() * 6.28), 0, 1) ** 6
    bright = 1 + 0.22 * rays * np.exp(-np.clip(d - 1, 0, None) * 0.55) * (d > 1)
    ys = np.clip(yy, 0, H - 1); xs = xx % W
    img[ys, xs] *= bright[:, :, None]
Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)).save("moon_4k.jpg", quality=90)
print("moon_4k.jpg done")

# ---- Sun disc ----
S = 4096
gran = fbm(S, S, 96, 6, wrap_x=False)
cells = fbm(S, S, 384, 3, wrap_x=False)
hot = 0.78 + 0.5 * (gran - 0.5) + 0.34 * (cells - 0.5)
sun = np.zeros((S, S, 3), np.float32)
sun[:, :, 0] = np.clip(hot * 1.12, 0, 1)
sun[:, :, 1] = np.clip(hot * 0.94, 0, 1)
sun[:, :, 2] = np.clip(hot * 0.72 - 0.08, 0, 1)
for _ in range(46):  # sunspots with penumbra
    cx, cy = rng.normal(0.5, 0.24) * S, rng.normal(0.5, 0.24) * S
    r = float(np.exp(rng.normal(np.log(38), 0.8)))
    x0, x1 = int(cx - r * 3), int(cx + r * 3); y0, y1 = int(cy - r * 3), int(cy + r * 3)
    yy, xx = np.mgrid[y0:y1, x0:x1]
    d = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / r
    pen = np.clip(1 - (d - 0.55) / 1.5, 0, 1)
    umb = np.clip(1 - d / 0.62, 0, 1)
    ys = np.clip(yy, 0, S - 1); xs = np.clip(xx, 0, S - 1)
    sun[ys, xs] *= (1 - 0.45 * pen[:, :, None]) * (1 - 0.62 * umb[:, :, None])
Image.fromarray((np.clip(sun, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.6)).save("sun_4k.jpg", quality=90)
print("sun_4k.jpg done")
