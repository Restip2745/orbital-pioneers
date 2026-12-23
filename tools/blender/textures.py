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


def plates(rows, seam=1.6):
    """Staggered plating: signed groove depth, a tone per plate, and the rivet dots along its edges."""
    groove, tone, rivet = np.zeros((N, N)), np.zeros((N, N)), np.zeros((N, N))
    y0 = 0
    for h, cuts in rows:
        row = (Y >= y0) & (Y < y0 + h)
        xs = sorted(cuts)
        for a, b in zip(xs, xs[1:] + [xs[0] + N]):
            inside = row & (((X - a) % N) < (b - a))
            tone[inside] = rng.normal(0, 1)
            dx = np.minimum((X - a) % N, (b - X) % N)
            dy = np.minimum(Y - y0, y0 + h - Y)
            edge = np.minimum(dx, dy)
            groove[inside] = np.maximum(groove, np.exp(-(edge / seam) ** 2))[inside]
            inset = 7
            for (u, v, other) in ((dx, dy, Y - y0), (dy, dx, (X - a) % N)):
                along = (other + 8) % 16 - 8
                d = np.hypot(u - inset, along)
                rivet[inside] = np.maximum(rivet, np.where(v > inset - 1, np.clip(2.2 - d, 0, 1), 0))[inside]
        y0 += h
    return groove, tone, rivet


def main():
    os.makedirs(OUT, exist_ok=True)
    fine, broad = noise(0.4, 40), noise(1.6, 2, 60)
    streak = noise(1.2, 2, 200, (0.12, 1))     # runs along v

    # Painted hull: big aligned plates with a few access panels, fine seams, faint streaks and handling marks.
    g, t, rv = plates([(192, [0, 256]), (64, [0, 96, 256]), (192, [0, 256]), (64, [0, 256, 400])], 0.95)
    dirt = np.clip(0.5 + 0.35 * broad + 0.25 * streak, 0, 1)
    write('hull', 0.95 + 0.018 * t - 0.27 * g - 0.05 * rv - 0.07 * dirt + 0.006 * fine,
          -1.5 * g + 0.5 * rv + 0.10 * broad + 0.03 * t, 1.0, 0.72 + 0.10 * t * 0.5 + 0.22 * dirt + 0.2 * g)

    # Bare and dark metal: larger sheets, brushed grain, scuffs.
    g, t, rv = plates([(256, [0, 256]), (256, [0, 128, 256])], 1.0)
    brushed = noise(0.5, 8, 256, (0.05, 1))
    scuff = np.clip(noise(1.0, 6, 120) - 1.1, 0, 1)
    write('metal', 0.88 + 0.03 * t - 0.26 * g - 0.04 * rv + 0.02 * brushed + 0.14 * scuff - 0.05 * np.clip(broad, 0, 2),
          -1.6 * g + 0.7 * rv + 0.05 * brushed + 0.05 * broad, 1.0, 0.75 + 0.05 * brushed + 0.12 * np.clip(broad, -1, 1.5) - 0.2 * scuff)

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
