"""
Orbital Dawn: the shared surface textures (tileable, 512 px), made from code.

    "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --factory-startup --python tools/blender/textures.py

Outputs src/models/textures/<kind>_{c,n,r}.webp:
    c  tint, multiplies the material's own colour (neutral, close to white)
    n  tangent-space normal map
    r  roughness multiplier (green channel)
One set per kind of surface, shared by every model; src/models/surfaces.json
says which material uses which set.
"""
import os

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.abspath(os.path.join(HERE, '..', '..', 'src', 'models', 'textures'))
N = 512
rng = np.random.default_rng(7)
Y, X = np.mgrid[0:N, 0:N].astype(np.float64)


def noise(beta, lo=1, hi=N // 2, stretch=(1, 1)):
    """Tileable noise, 1/f^beta, zero mean, unit deviation (periodic because it is built in frequency space)."""
    fy = np.fft.fftfreq(N)[:, None] * N * stretch[0]
    fx = np.fft.fftfreq(N)[None, :] * N * stretch[1]
    f = np.hypot(fx, fy)
    amp = np.where((f >= lo) & (f <= hi), 1 / np.maximum(f, 1) ** beta, 0)
    spec = amp * np.exp(2j * np.pi * rng.random((N, N)))
    v = np.fft.ifft2(spec).real
    return (v - v.mean()) / v.std()


def wrap(d):
    return (d + N / 2) % N - N / 2


def normal(h, strength):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    n = np.stack([-dx, -dy, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5


def save(name, img, quality):
    if img.ndim == 2:
        img = np.repeat(img[..., None], 3, -1)
    px = np.ones((N, N, 4), np.float32)
    px[..., :3] = np.clip(img, 0, 1)
    im = bpy.data.images.new(name, N, N, alpha=False)
    im.colorspace_settings.name = 'Non-Color'
    im.pixels.foreach_set(px.ravel())
    path = os.path.join(OUT, name + '.webp')
    im.filepath_raw = path
    im.file_format = 'WEBP'
    im.save(filepath=path, quality=quality)
    print(f'[tex] {name} {os.path.getsize(path) // 1024} KB')


def write(kind, c, h, strength, r):
    save(f'{kind}_c', c, 70)
    save(f'{kind}_n', normal(h, strength), 80)
    if r is not None:
        save(f'{kind}_r', r, 60)


def covers(rows, seam=1.5):
    """Broad plain covers in rows: the shadow gaps between them, and a tone for each."""
    gap, tone = np.zeros((N, N)), np.zeros((N, N))
    y0 = 0
    for h, cuts in rows:
        row = (Y >= y0) & (Y < y0 + h)
        xs = sorted(cuts)
        for a, b in zip(xs, xs[1:] + [xs[0] + N]):
            inside = row & (((X - a) % N) < (b - a))
            tone[inside] = rng.normal(0, 1)
            edge = np.minimum(np.minimum((X - a) % N, (b - X) % N), np.minimum(Y - y0, y0 + h - Y))
            gap[inside] = np.exp(-(edge / seam) ** 2)[inside]
        y0 += h
    return gap, tone


def box_edge(x0, y0, w, h, r):
    """Distance to the outline of a rounded rectangle."""
    qx, qy = np.abs(X - x0 - w / 2) - w / 2 + r, np.abs(Y - y0 - h / 2) - h / 2 + r
    return np.abs(np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r)


def note(x0, y0, w, h=4):
    """A line of stencilled lettering, too small to read: strokes with gaps between words."""
    ink = ((X >= x0) & (X < x0 + w) & (Y >= y0) & (Y < y0 + h)).astype(float)
    if h > 5:
        return ink
    k = ((X - x0) // 4).astype(int) % 13
    return ink * np.isin(k, (3, 9), invert=True) * ((X - x0) % 4 < 3) * np.where((X + Y) % 3 < 1, 0.55, 1)


def main():
    os.makedirs(OUT, exist_ok=True)
    fine, broad = noise(0.4, 40), noise(1.6, 2, 60)
    streak = noise(1.2, 2, 200, (0.12, 1))     # runs along v

    # Painted hull: broad smooth covers with thin shadow gaps, a flush hatch held by corner
    # fasteners, and the small stencilled notes real flight hardware is covered in. No rivet rows.
    g, t = covers([(320, [0, 320]), (192, [0, 192, 384])])
    hatch = np.zeros((N, N))
    for x0, y0, w, h in ((52, 60, 96, 72), (400, 372, 64, 92)):
        d = box_edge(x0, y0, w, h, 10)
        hatch = np.maximum(hatch, np.exp(-(d / 1.3) ** 2))
        for cx in (x0 + 9, x0 + w - 9):
            for cy in (y0 + 9, y0 + h - 9):
                hatch = np.maximum(hatch, 0.8 * np.clip(2.6 - np.hypot(X - cx, Y - cy), 0, 1))
    ink = np.zeros((N, N))
    for x0, y0, lines in ((160, 112, (34, 26)), (24, 352, (40, 40, 22)), (336, 36, (30, 18)), (228, 470, (44, 30))):
        for k, w in enumerate(lines):
            ink = np.maximum(ink, note(x0, y0 - k * 7, w))
    red = note(212, 340, 10, 12)
    dirt = np.clip(0.5 + 0.35 * broad + 0.25 * streak, 0, 1)
    tint = 0.965 + 0.012 * t - 0.30 * g - 0.20 * hatch - 0.035 * dirt + 0.004 * fine
    tint = np.repeat(tint[..., None], 3, -1) * (1 - 0.62 * ink[..., None])
    tint *= 1 - red[..., None] * np.array([0.22, 0.78, 0.82])
    write('hull', tint, -1.5 * g - 0.7 * hatch + 0.05 * broad + 0.02 * t, 1.0, 0.86 + 0.03 * t + 0.12 * dirt + 0.1 * g)

    # Painted structure and bare metal: plain sheets with an occasional joint, faint brushing, worn spots.
    g, t = covers([(512, [0, 320])])
    brushed = noise(0.5, 8, 256, (0.05, 1))
    scuff = np.clip(noise(1.0, 6, 120) - 1.5, 0, 1)
    write('metal', 0.93 + 0.015 * t - 0.22 * g + 0.012 * brushed + 0.07 * scuff - 0.03 * np.clip(broad, 0, 2),
          -1.4 * g + 0.04 * brushed + 0.04 * broad, 1.0, 0.82 + 0.05 * brushed + 0.10 * np.clip(broad, -1, 1.5) - 0.15 * scuff)

    # Quilted thermal blanket: white cloth stitched in squares, puffed between the seams.
    q = N / 6
    ex, ey = np.minimum(X % q, q - X % q), np.minimum(Y % q, q - Y % q)
    puff = 1 - np.exp(-np.minimum(ex, ey) / 6)
    stitch = np.where(np.minimum(ex, ey) < 1.5, ((X + Y) % 7 < 4) * 1.0, 0)
    wrinkle = noise(1.4, 5, 90)
    write('quilt', 0.80 + 0.17 * puff - 0.10 * stitch + 0.012 * wrinkle + 0.01 * fine, 4.5 * puff + 0.45 * wrinkle + 0.04 * fine, 0.8, None)

    # Soil, sandbags, sinter-concrete, ice, cloth: grain at several sizes.
    lumps = noise(1.3, 3, 200)
    pits = np.clip(noise(0.7, 20, 90) - 1.4, 0, 1)
    write('grain', 0.88 + 0.045 * lumps + 0.02 * fine - 0.14 * pits, 0.8 * lumps + 0.10 * fine - 1.0 * pits, 0.7, None)

    # Crinkled insulation foil: creases where cells of a jittered grid meet.
    pts = rng.random((90, 2)) * N
    d = np.stack([np.hypot(wrap(X - px), wrap(Y - py)) for px, py in pts])
    near = np.argsort(d, 0)[:2]
    d.sort(0)
    slope = rng.normal(0, 1, (90, 2))
    facet = sum(slope[near[0], k] * wrap(c - pts[near[0], k]) for k, c in enumerate((X, Y)))
    crease = np.exp(-((d[1] - d[0]) / 5) ** 2)
    h = 0.12 * facet + 2.4 * crease + 1.0 * noise(1.5, 4, 80)
    write('foil', 0.90 + 0.10 * crease + 0.03 * broad, h, 0.45, 0.8 + 0.12 * broad * 0.6 + 0.1 * crease)

    # Solar cells: 4 x 4 per tile, clipped corners, busbars, fingers.
    s = N // 4
    cx, cy = X % s, Y % s
    ex, ey = np.minimum(cx, s - cx), np.minimum(cy, s - cy)
    gap = ((np.minimum(ex, ey) < 2.5) | (ex + ey < 20)).astype(float)
    bus = (np.abs((cx % (s / 3)) - s / 6) < 1.2).astype(float) * (1 - gap)
    finger = ((Y % 6) < 1).astype(float) * (1 - gap)
    tone = rng.normal(0, 1, (4, 4))[(Y // s).astype(int), (X // s).astype(int)]
    c = np.stack([0.50 + 0.03 * tone, 0.52 + 0.035 * tone, 0.58 + 0.05 * tone], -1)
    line = np.clip(0.42 * bus + 0.10 * finger + 0.42 * gap, 0, 1)[..., None]
    write('solar', c + line, -1.5 * gap + 0.4 * bus, 0.8, 0.6 + 0.4 * np.clip(gap + bus, 0, 1))

    # Radiator: coolant tubes under a white skin, headers every half tile.
    tube = np.abs(np.sin(np.pi * X / 32)) ** 0.6
    head = np.exp(-(np.minimum(Y % 256, 256 - Y % 256) / 4) ** 2)
    write('radiator', 0.80 + 0.14 * tube - 0.30 * head - 0.04 * dirt, 3.2 * tube * (1 - head) + 1.5 * head, 1.0, None)


main()
