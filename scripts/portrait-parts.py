"""
Phase 2 part layers: every part image is an edit of its sex's master (p_{s}_master_base),
so a part layer = the pixels that changed, inside the area that part may touch.
Usage: python3 scripts/portrait-parts.py <inDir> <outDir>
Writes <outDir>/<stem>.webp (RGBA, 512 px) + parts.json.
"""
import json, sys, glob, re
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

N, OUT = 1024, 512


def load(p):
    return np.asarray(Image.open(p).convert('RGB').resize((N, N), Image.LANCZOS)).astype(float)


def key(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    k = np.minimum(r, b) - g
    a = np.clip((170 - k) / 100, 0, 1)
    out = rgb.copy()
    spill = np.clip(np.minimum(r, b) - g, 0, None) * (1 - a)
    out[..., 0] -= spill * 0.5
    out[..., 2] -= spill * 0.5
    return np.dstack([np.clip(out, 0, 255), a * 255])


def lum0(x):
    return x @ np.array([0.3, 0.59, 0.11])


def changed(a, m, thr=55, open_it=2, min_px=150):
    d = np.abs(a - m).sum(2) > thr
    if open_it:
        d = ndi.binary_opening(d, iterations=open_it)          # drop 1-2 px outline jitter
    lab, n = ndi.label(d)
    if n:
        sizes = ndi.sum(d, lab, range(1, n + 1))
        d = np.isin(lab, 1 + np.flatnonzero(sizes >= min_px))
    return d


def body_region(m, cx, ey1, ty0):
    """Clothes may cover everything below the chin, and beside the jaw / neck from mouth height
    down: the face itself is found row by row as the skin run around the centre line."""
    cx = int(cx)
    r, g, b = m[..., 0], m[..., 1], m[..., 2]
    skin = (r > 75) & (r >= g) & (g >= b - 5) & (r - b > 22) & (r - b < 120)
    luma = m.mean(2)
    chin = ty0 + 20
    while chin < N - 1 and luma[chin, cx] > 110:       # walk down the centre line to the chin outline
        chin += 1
    region = np.zeros((N, N), bool)
    region[chin + 2:] = True
    for y in range(int(ty0), chin + 2):
        row = skin[y]
        l = cx
        while l > 0 and (row[l] or luma[y, l] > 110):
            l -= 1
        rr = cx
        while rr < N - 1 and (row[rr] or luma[y, rr] > 110):
            rr += 1
        region[y, :max(0, l - 4)] = True
        region[y, rr + 5:] = True
    return region


def box_of(mask):
    ys, xs = np.where(mask)
    return (xs.min(), ys.min(), xs.max(), ys.max()) if len(xs) else None


def robot_parts(src, dst, meta):
    """Robots: one bare grey chassis master; head shells, chassis armour and accessories are edits of it.
    The code tints the grey metal (paint) and draws the face as a kaomoji on the black screen,
    so each head records its screen box and the top of its head (head-mounted accessories follow it)."""
    found = sorted((p for p in glob.glob(str(src / 'p_r_*')) if re.search(r'\.(jpe?g|png)$', p)), key=lambda p: Path(p).stat().st_mtime)
    files = {re.sub(r'\.(jpe?g|png)$', '', Path(p).name): p for p in found}
    if 'p_r_master_base' not in files:
        return
    m = load(files['p_r_master_base'])
    yy, xx = np.mgrid[0:N, 0:N]
    fg_of = lambda img: key(img)[..., 3] > 128

    def screen_of(img, near=None):
        dark = (img.mean(2) < 32) & fg_of(img)
        dark = ndi.binary_opening(dark, iterations=2)
        lab, n = ndi.label(dark)
        if not n:
            return None
        best, score = None, -1
        for i in range(1, n + 1):
            c = lab == i
            if near is not None:
                sc = (c & near).sum()
            else:
                ys = np.where(c)[0]
                sc = c.sum() if ys.mean() < N * 0.55 else 0
            if sc > score:
                best, score = c, sc
        return ndi.binary_fill_holes(best)

    scr_m = screen_of(m)
    sx0, sy0, sx1, sy1 = box_of(scr_m)
    cx = (sx0 + sx1) / 2
    fg = fg_of(m)
    # shoulders start where the silhouette gets much wider than the screen
    shoulder = next(y for y in range(sy1, N) if fg[y].sum() > 2.2 * (sx1 - sx0))

    def face_of(sc):
        # where the kaomoji fits: the band of rows (about a third of the screen) whose narrowest row is widest
        ys = np.where(sc.any(1))[0]
        h = ys[-1] - ys[0]
        band = max(8, int(h * 0.34))
        best, bx = None, -1
        for y in range(ys[0], ys[-1] - band, 4):
            rows = sc[y:y + band]
            lo = max(np.argmax(r) for r in rows)
            hi = min(N - np.argmax(r[::-1]) for r in rows)
            if hi - lo > bx:
                best, bx = (lo, y, hi, y + band), hi - lo
        return best

    def top_of(img):
        col = fg_of(img)[:, int(cx) - 8:int(cx) + 8].any(1)
        return int(np.argmax(col))

    def ob(b):
        return [int(v // 2) for v in b]

    base = key(m)
    Image.fromarray(base.astype(np.uint8), 'RGBA').resize((OUT, OUT), Image.LANCZOS).save(dst / 'p_r_master_base.webp', quality=90)
    meta['p_r_master_base'] = {'sex': 'r', 'kind': 'master', 'box': [0, 0, OUT, OUT], 'screen': ob((sx0, sy0, sx1, sy1)), 'face': ob(face_of(scr_m)), 'top': top_of(m) // 2}
    print('p_r_master_base', meta['p_r_master_base'])
    for stem, p in sorted(files.items()):
        if stem == 'p_r_master_base':
            continue
        kind = stem.split('_')[2]
        a = load(p)
        extra = {}
        if kind == 'shell':
            mask = changed(a, m) & (yy < shoulder + 10)
            sc = screen_of(a, near=scr_m)
            if sc is not None:
                extra['screen'] = ob(box_of(sc))
                extra['face'] = ob(face_of(sc))
            extra['top'] = top_of(a) // 2
        elif kind == 'chassis':
            mask = changed(a, m) & (yy > sy1 + 10)
        else:
            mask = changed(a, m)
        mask = ndi.binary_closing(mask, iterations=3)
        mask = ndi.binary_fill_holes(mask)
        mask = ndi.binary_dilation(mask, iterations=3)
        soft = ndi.gaussian_filter(mask.astype(float), 2.0)
        rgba = key(a)
        rgba[..., 3] = rgba[..., 3] * np.clip(soft * 1.3, 0, 1)
        bb = box_of(soft > 0.02)
        if not bb:
            continue
        if kind == 'acc':
            extra['head'] = bool(bb[3] < shoulder)
        im = Image.fromarray(rgba.astype(np.uint8), 'RGBA').resize((OUT, OUT), Image.LANCZOS)
        x0, y0, x1, y1 = [v // 2 for v in bb]
        x1, y1 = min(OUT, x1 + 1), min(OUT, y1 + 1)
        im.crop((x0, y0, x1, y1)).save(dst / f'{stem}.webp', quality=90)
        meta[stem] = {'sex': 'r', 'kind': kind, 'box': [int(x0), int(y0), int(x1), int(y1)], **extra}
        print(stem, meta[stem])


def main(src, dst):
    src, dst = Path(src), Path(dst)
    dst.mkdir(parents=True, exist_ok=True)
    meta = {}
    for s in ('f', 'm'):
        mp = next(iter(sorted(src.glob(f'p_{s}_master_base.*'), key=lambda p: p.stat().st_mtime, reverse=True)), None)
        if not mp:
            continue
        m = load(mp)
        # same stem twice (e.g. a redone .jpg next to a bad .jpeg): the newest file wins
        found = sorted((p for p in glob.glob(str(src / f'p_{s}_*')) if re.search(r'\.(jpe?g|png)$', p)), key=lambda p: Path(p).stat().st_mtime)
        files = {re.sub(r'\.(jpe?g|png)$', '', Path(p).name): p for p in found}
        # anchors from the master's own blink / talk edits
        eyes = changed(load(files[f'p_{s}_master_blink']), m) if f'p_{s}_master_blink' in files else None
        talk = np.zeros((N, N), bool)
        for t in ('talk1', 'talk2', 'talk3'):
            k = f'p_{s}_master_{t}'
            if k in files:
                talk |= changed(load(files[k]), m)
        eb, tb = box_of(eyes), box_of(talk)
        ex0, ey0, ex1, ey1 = eb
        tx0, ty0, tx1, ty1 = tb
        cx = (ex0 + ex1) / 2
        half = (ex1 - ex0) / 2
        yy, xx = np.mgrid[0:N, 0:N]
        R = {
            'eyes': (yy > ey0 - 70) & (yy < ey1 + 25) & (abs(xx - cx) < half + 40),
            'mouth': (yy > ty0 - 10) & (yy < ty1 + 30) & (abs(xx - cx) < (tx1 - tx0) / 2 + 30),
            'face': (yy > ey0 - 90) & (yy < ty1 + 60) & (abs(xx - cx) < half + 70),
            'body': body_region(m, cx, ey1, ty0),
        }
        inner = (yy > ey0 - 6) & (yy < ty1 + 30) & (abs(xx - cx) < half + 8)   # hair never paints over the eyes, nose or mouth
        R['hair'] = ~inner
        brows = (yy > ey0 - 50) & (yy < ey1 + 10) & (abs(xx - cx) < half + 15)
        R['shape'] = (yy > ey0 - 40) & (yy < ty1 + 130) & (abs(xx - cx) < half + 130) & ~((yy > ey0 - 30) & (yy < ty1 + 15) & (abs(xx - cx) < half - 10))
        R['build'] = R['body']
        eye_tight = (yy > ey0 - 8) & (yy < ey1 + 8) & (abs(xx - cx) < half + 10)
        R['beard'] = (yy > ey1 + 15) & (yy < ty1 + 120) & (abs(xx - cx) < half + 95)
        R['acc'] = np.ones((N, N), bool)
        R['skin'] = np.ones((N, N), bool)
        region_of = {'master': None, 'hair': 'hair', 'eyes': 'eyes', 'face': 'face', 'beard': 'beard', 'outfit': 'body', 'outfitb': 'body', 'build': 'build', 'shape': 'shape', 'acc': 'acc', 'helmet': 'acc', 'helmetb': 'acc'}
        base = key(m)
        Image.fromarray(base.astype(np.uint8), 'RGBA').resize((OUT, OUT), Image.LANCZOS).save(dst / f'p_{s}_master_base.webp', quality=90)
        meta[f'p_{s}_master_base'] = {'sex': s, 'kind': 'master', 'box': [0, 0, OUT, OUT]}
        def save_base(img, stem, only=None):
            b = key(img)
            if only is None:
                Image.fromarray(b.astype(np.uint8), 'RGBA').resize((OUT, OUT), Image.LANCZOS).save(dst / f'{stem}.webp', quality=90)
            # skin mask: warm, fairly bright pixels (grey suit, eye whites and line art drop out)
            r, g, bl = img[..., 0], img[..., 1], img[..., 2]
            skin = (r > 75) & (r >= g) & (g >= bl - 5) & (r - bl > 22) & (r - bl < 120) & (b[..., 3] > 200)
            skin = ndi.binary_opening(skin, iterations=1)
            skin = ndi.binary_closing(skin, iterations=4)        # keep line art inside the face
            if only is not None:
                skin &= only
            sm = ndi.gaussian_filter(skin.astype(float), 1.5)
            # white with the mask in alpha, so several masks can be stacked in one SVG <mask>
            rgba = np.dstack([np.full((N, N, 3), 255.0), sm * 255]).astype(np.uint8)
            Image.fromarray(rgba, 'RGBA').resize((OUT, OUT), Image.LANCZOS).save(dst / f'{stem}_skin.webp', quality=85)
        save_base(m, f'p_{s}_master_base')
        # the master's skin mask keeps its old name
        (dst / f'p_{s}_master_base_skin.webp').replace(dst / f'p_{s}_skin.webp')
        for stem, p in sorted(files.items()):
            kind = stem.split('_')[2]
            if stem == f'p_{s}_master_base' or (stem.endswith('_helmet_eva') and f'p_{s}_helmet_suit' in files):
                continue                            # the full EVA suit replaces the helmet-only edit
            reg = 'eyes' if stem.endswith('blink') or kind == 'eyes' else ('mouth' if 'talk' in stem else region_of.get(kind, 'acc'))
            a = load(p)
            ref = m
            if kind == 'build':
                save_base(a, stem, only=R['build'])
            if kind == 'shape':                     # face shapes replace the whole base (layers can't erase the old outline)
                save_base(a, stem)
                meta[stem] = {'sex': s, 'kind': kind, 'box': [0, 0, OUT, OUT]}
                print(stem, 'base')
                continue
            if kind == 'outfitb':                   # outfits for the broad build are edits of that build
                ref = load(files[f'p_{s}_build_broad'])
            if kind == 'beard':                     # facial hair: pixels that turned greyer (lips and skin stay out)
                sat = lambda x: x.max(2) - x.min(2)
                mask = (np.abs(a - m).sum(2) > 20) & (sat(a) < sat(m) - 6) & R[reg]
                mask = ndi.binary_closing(mask, iterations=2)
                mask = ndi.binary_dilation(mask, iterations=1)
            elif kind in ('helmet', 'helmetb'):                  # shell, visor rim, dark interior, neck ring; the face stays see-through
                mask = changed(a, m, thr=25, open_it=1, min_px=200)
                mask = ndi.binary_fill_holes(ndi.binary_closing(mask, iterations=4))
                same = np.abs(a - m).sum(2) < 40
                visor = ((xx - cx) / (half + 75)) ** 2 + ((yy - (ey0 + ty1) / 2) / ((ty1 - ey0) / 2 + 150)) ** 2 < 1
                mask &= ~(visor & ndi.binary_opening(same, iterations=2))
                mask &= ~((yy > ey0 - 10) & (yy < ty1 + 5) & (abs(xx - cx) < half + 5))
                ar, ag, ab = a[..., 0], a[..., 1], a[..., 2]
                skin_px = (ar > 75) & (ar >= ag) & (ag >= ab - 5) & (ar - ab > 22) & (ar - ab < 120)
                mask &= ~(visor & ndi.binary_dilation(skin_px, iterations=1))   # skin seen through the glass comes from the base
                mask &= yy < ty1 + 85                 # nothing below the neck ring
                mask |= (key(m)[..., 3] < 128) & (key(a)[..., 3] > 128) & (yy < ty1 + 85)   # anything drawn over the old background (dark helmet interior)
                if stem.endswith('_suit'):            # full EVA suit: everything below the neck ring that isn't background
                    mask |= (yy >= ty1 + 85) & (key(a)[..., 3] > 128)
                mask = ndi.binary_opening(mask, iterations=1)
            elif kind == 'face':                    # lines, scars, freckles: skip the master's own line art and eyes
                mask = changed(a, m, thr=30, open_it=0, min_px=6) & R[reg] & ~eye_tight
                mask = ndi.binary_dilation(ndi.binary_closing(mask, iterations=1), iterations=1)
            else:
                mask = (changed(a, ref, thr=40, open_it=0, min_px=30) if kind == 'shape' else changed(a, ref)) & R[reg]
                if kind == 'hair':                  # grey hair over the grey suit: a lower threshold finds it
                    mask |= changed(a, m, thr=40) & R['hair']
                    mask |= changed(a, m, thr=22, open_it=3, min_px=400) & R['hair'] & ~brows
                    mask = ndi.binary_closing(mask, iterations=4)
                mask = ndi.binary_closing(mask, iterations=3)
                mask = ndi.binary_fill_holes(mask)
                mask = ndi.binary_dilation(mask, iterations=3)
                if kind == 'hair':                  # over the suit: only neutral-grey strands that really changed (no filled-in suit between them)
                    suit = R['body'] & (key(m)[..., 3] > 128) & (yy > ty1)
                    hb = (ndi.gaussian_filter(a[..., 2] - a[..., 0], 2) < 3.5) & (np.abs(a - m).sum(2) > 10)
                    hb = ndi.binary_opening(hb, iterations=1)
                    lab, n = ndi.label(hb)
                    if n:
                        sizes = ndi.sum(hb, lab, range(1, n + 1))
                        hb = np.isin(lab, 1 + np.flatnonzero(sizes >= 250))
                    hb = ndi.binary_dilation(ndi.binary_closing(hb, iterations=2), iterations=1)
                    mask = (mask & ~suit) | (hb & suit & ndi.binary_dilation(mask, iterations=12))
            soft = ndi.gaussian_filter(mask.astype(float), 1.2 if kind in ('face', 'beard') else 2.0)
            rgba = key(a)
            if kind in ('helmet', 'helmetb'):       # background seen through the glass: dark helmet interior
                fg = rgba[..., 3] > 128
                hole = ndi.gaussian_filter((ndi.binary_fill_holes(fg) & ~fg & (yy < ty1 + 120)).astype(float), 1.5)
                rgba[..., :3] = rgba[..., :3] * (1 - hole[..., None]) + np.array([46, 52, 62]) * hole[..., None]
                rgba[..., 3] = np.maximum(rgba[..., 3], hole * 235)
                soft = np.maximum(soft, hole)
            rgba[..., 3] = rgba[..., 3] * np.clip(soft * 1.3, 0, 1)
            if kind == 'acc':                       # skin seen through lenses / visors comes from the (re-tinted) base instead
                d = np.abs(a - m).sum(2)
                ar, ag, ab = a[..., 0], a[..., 1], a[..., 2]
                skin_px = (ar > 75) & (ar >= ag) & (ag >= ab - 5) & (ar - ab > 22) & (ar - ab < 120)
                see = (d < 28) | (skin_px & (d < 70))
                # around the eyes only line art (frames, lashes) is dark: anything lighter is face seen through a lens
                eye_band = (yy > ey0 - 25) & (yy < ey1 + 25)
                see |= (lum0(a) > 150) & (ar >= ag) & (ag >= ab - 5) & (ar - ab > 8) & (d < 110)   # pale skin next to the gear
                see |= eye_band & (lum0(a) > 115) & ((a.max(2) - a.min(2)) < 90)
                see = ndi.binary_opening(see, iterations=1)
                # lens glare (brighter than the face under it): keep only the brightening, as a translucent highlight
                lum = lambda x: x @ np.array([0.3, 0.59, 0.11])
                bright = (lum(a) > lum(m) + 4) & (rgba[..., 3] > 0)
                al = np.clip(((a - m) / (255.0 - m + 1e-3)).max(2), 0, 1)
                col = np.clip((a - (1 - al[..., None]) * m) / np.maximum(al, 1e-3)[..., None], 0, 255)
                rgba[..., :3] = np.where(bright[..., None], col, rgba[..., :3])
                rgba[..., 3] = np.where(bright, rgba[..., 3] * np.clip((al - 0.15) / 0.85, 0, 1), rgba[..., 3] * (1 - ndi.gaussian_filter(see.astype(float), 0.8)))
            if kind in ('hair', 'beard'):           # hair is drawn grey: drop skin and brows that came along (they'd be recoloured)
                satu = a.max(2) - a.min(2)
                keep = np.clip((34 - satu) / 12, 0, 1)
                keep = np.maximum(keep, ((a.mean(2) < 45) & ~brows).astype(float))
                keep[brows & (a.mean(2) < 110)] = 0  # the master's own eyebrows
                if kind == 'hair':                  # the undersuit is bluish grey, hair neutral grey: suit bits Gemini redrew stay out
                    blue = a[..., 2] - a[..., 0]
                    keep *= np.where(R['body'], np.clip((9 - ndi.gaussian_filter(blue, 1.5)) / 5, 0, 1), 1)
                rgba[..., 3] *= ndi.gaussian_filter(keep, 0.8)
            bb = box_of(soft > 0.02)
            if not bb:
                continue
            im = Image.fromarray(rgba.astype(np.uint8), 'RGBA').resize((OUT, OUT), Image.LANCZOS)
            x0, y0, x1, y1 = [v // 2 for v in bb]
            x1, y1 = min(OUT, x1 + 1), min(OUT, y1 + 1)
            im.crop((x0, y0, x1, y1)).save(dst / f'{stem}.webp', quality=90)
            meta[stem] = {'sex': s, 'kind': kind, 'region': reg, 'box': [int(x0), int(y0), int(x1), int(y1)]}
            print(stem, reg, meta[stem]['box'])
    robot_parts(src, dst, meta)
    (dst / 'parts.json').write_text(json.dumps(meta, indent=1))


if __name__ == '__main__':
    main(*sys.argv[1:3])
