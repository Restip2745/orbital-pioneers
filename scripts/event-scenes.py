"""Event-dialog scene art: Gemini plates and parts -> src/ui/scenes/art.

Usage: python3 scripts/event-scenes.py <sources dir> src/ui/scenes/art

Sources (all 3456x1152 except plate_storm, painted in one Gemini editor session):
  plate_*.jpeg   whole scenes, shown as they are
  edit_*.jpeg    the dusk plate with one part added; the part is cut out by diffing
                 against the image it was painted onto (see PARTS)
Prints each part's spot on the plate, in percent, for src/ui/scenes/index.ts.
"""
import sys, glob, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd

SRC, OUT = sys.argv[1], sys.argv[2]
W, H = 3456, 1152
PLATE = (1260, 420)

# part: (painted image, image it was painted onto, search box x0,y0,x1,y1, drop ground-coloured pixels below y)
PARTS = {
    'lander': ('edit_lander', 'plate_dusk', (700, 150, 1800, 1100), 820),
    'outpost': ('edit_outpost', 'edit_lander', (1900, 500, 3000, 1000), None),
    'robot': ('edit_robot', 'plate_dusk', (900, 420, 1700, 1080), None),
    # the pointing astronaut on the left of the group (the box stops short of their neighbour)
    'crew': ('plate_people', 'plate_dusk', (1655, 420, 1998, 1100), None),
}


def load(name):
    return np.asarray(Image.open(os.path.join(SRC, name + '.jpeg')).convert('RGB').resize((W, H)), dtype=np.int16)


def biggest(m, frac):
    lab, n = nd.label(m)
    if not n:
        return m
    sizes = nd.sum(m, lab, range(1, n + 1))
    return np.isin(lab, 1 + np.where(sizes >= sizes.max() * frac)[0])


def cut(name, painted, under, box, ground_below):
    x0, y0, x1, y1 = box
    a, b = load(painted)[y0:y1, x0:x1], load(under)[y0:y1, x0:x1]
    m = nd.median_filter(np.abs(a - b).sum(2), 5) > 38
    m = biggest(nd.binary_opening(m, iterations=2), 0.02)
    m = nd.binary_fill_holes(nd.binary_closing(m, iterations=6))
    if ground_below is not None:
        r, g, bl = (a[..., i].astype(float) for i in range(3))
        mx = np.maximum(np.maximum(r, g), bl)
        sat = (mx - np.minimum(np.minimum(r, g), bl)) / (mx + 1)
        ground = (sat > 0.30) & (r > g) & (g > bl) & (mx > 70)
        low = (np.arange(a.shape[0])[:, None] + y0) > ground_below
        m = biggest(nd.binary_opening(m & ~(ground & low), iterations=2), 0.01)
    else:
        m = nd.binary_erosion(m, iterations=1)
    alpha = Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))
    im = Image.fromarray(a.astype(np.uint8))
    im.putalpha(alpha)
    bb = im.getbbox()
    im = im.crop(bb)
    k = PLATE[0] / W
    im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS).save(os.path.join(OUT, name + '.webp'), quality=85, method=6)
    L, T, R, B = bb[0] + x0, bb[1] + y0, bb[2] + x0, bb[3] + y0
    print(f"{name}: left {100 * L / W:.1f}, top {100 * T / H:.1f}, width {100 * (R - L) / W:.1f}, height {100 * (B - T) / H:.1f}")


def dust():
    """A horizontally tileable strip of blowing dust (alpha), 640x210."""
    w, h = 640, 210
    rng = np.random.default_rng(7)
    img = Image.new('L', (w * 3, h))
    d = ImageDraw.Draw(img)
    for _ in range(260):
        x, y = rng.uniform(0, w), rng.uniform(h * 0.15, h)
        ew, eh = rng.uniform(40, 220), rng.uniform(3, 18) * (0.4 + y / h)
        v = int(rng.uniform(40, 140))
        for dx in (0, w, 2 * w):
            d.ellipse([x + dx - ew / 2, y - eh / 2, x + dx + ew / 2, y + eh / 2], fill=v)
    al = np.asarray(img.filter(ImageFilter.GaussianBlur(6)), np.float32)[:, w:2 * w]
    al = np.clip(al * (0.35 + 0.9 * np.linspace(0, 1, h)[:, None]), 0, 255).astype(np.uint8)
    rgb = np.zeros((h, w, 3), np.uint8)
    rgb[...] = (196, 140, 92)
    Image.fromarray(np.dstack([rgb, al]), 'RGBA').save(os.path.join(OUT, 'dust.webp'), quality=80, method=6)


os.makedirs(OUT, exist_ok=True)
for f in sorted(glob.glob(os.path.join(SRC, 'plate_*.jpeg'))):
    Image.open(f).convert('RGB').resize(PLATE, Image.LANCZOS).save(os.path.join(OUT, os.path.basename(f)[:-5] + '.webp'), quality=80, method=6)
for name, (painted, under, box, gb) in PARTS.items():
    cut(name, painted, under, box, gb)
dust()
