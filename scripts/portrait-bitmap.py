"""
Pre-drawn portrait pipeline (phase 1): turn Gemini images on a flat magenta background
into game-ready frames.

For each character cNNN_{sex}_{culture}_{dept}:
  1. key out the magenta background (soft alpha + de-spill on the edges),
  2. find the eyes from the base/blink difference and the mouth from the talk frames,
  3. scale and move every frame so the eyes land on the template anchors,
  4. write a 512 px WebP base plus small patches for blink and talk1-3,
  5. report anything that looks wrong (frames that changed outside eyes/mouth, odd scale).

Usage: python3 scripts/portrait-bitmap.py <inputDir> <outDir>
Needs Pillow and numpy.
"""
import json, re, sys
from pathlib import Path
import numpy as np
from PIL import Image

FRAMES = ['base', 'blink', 'talk1', 'talk2', 'talk3']
OUT = 512                      # output canvas (template is 1024; everything scales by 0.5)
T = OUT / 1024
EYE_L, EYE_R = (438 * T, 524 * T), (590 * T, 524 * T)   # template anchors
EYE_DIST = EYE_R[0] - EYE_L[0]
NAME = re.compile(r'^(c\d{3})_([mfr])_([a-z]{1,2})_([a-z]{3})_(base|blink|talk[123])\.(png|jpe?g|webp)$', re.I)
CULTURE = {'cn': 0, 'jp': 1, 'kr': 2, 'sl': 3, 'la': 4, 'sa': 5, 'me': 6, 'af': 7, 'we': 8, 'x': -1}
DEPT = {'cmd': 0, 'eng': 1, 'med': 2, 'geo': 3, 'sec': 4, 'log': 5}


def key_magenta(rgb: np.ndarray) -> np.ndarray:
    """RGBA float array: magenta -> transparent, with the pink fringe pulled out of edges."""
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    k = np.minimum(r, b) - g                      # how magenta a pixel is
    alpha = np.clip(1 - (k - 70) / (170 - 70), 0, 1)
    # de-spill: in the edge band, pull red/blue down toward green by the magenta excess
    spill = np.clip(np.minimum(r, b) - np.maximum(g, (r + b) / 2 - 40) , 0, None) * (1 - alpha)
    out = np.dstack([r - spill, g, b - spill, alpha * 255])
    return np.clip(out, 0, 255)


def diff_mask(a: np.ndarray, b: np.ndarray, thr=90) -> np.ndarray:
    return np.abs(a[..., :3] - b[..., :3]).sum(2) > thr


def blocks(mask: np.ndarray, n=16, frac=0.15) -> np.ndarray:
    h, w = mask.shape
    return mask[: h - h % n, : w - w % n].reshape(h // n, n, w // n, n).mean((1, 3)) > frac


def centroid(bl: np.ndarray, n: int):
    ys, xs = np.where(bl)
    if not len(xs):
        return None
    return float(xs.mean() * n + n / 2), float(ys.mean() * n + n / 2), (int(xs.min() * n), int(ys.min() * n), int((xs.max() + 1) * n), int((ys.max() + 1) * n))


def process(stem: str, files: dict, out_dir: Path) -> dict:
    cid, sex, cult, dept = stem.split('_')
    rep = {'id': cid, 'stem': stem, 'issues': []}
    missing = [f for f in FRAMES if f not in files]
    if missing:
        rep['issues'].append('缺少：' + '、'.join(missing))
        if 'base' in missing:
            return rep
    imgs = {}
    for fr, p in files.items():
        im = Image.open(p).convert('RGB')
        if im.size[0] != im.size[1]:
            rep['issues'].append(f'{fr} 不是正方形 {im.size}')
        imgs[fr] = np.asarray(im.resize((1024, 1024), Image.LANCZOS)).astype(float)
    base = imgs['base']
    n = 8
    # eyes: blink difference split into the two halves around its own centre
    eyes = None
    if 'blink' in imgs:
        bl = blocks(diff_mask(imgs['blink'], base), n)
        c = centroid(bl, n)
        if c:
            mid = int(c[0] / n)
            left, right = bl.copy(), bl.copy()
            left[:, mid:] = False
            right[:, :mid] = False
            cl, cr = centroid(left, n), centroid(right, n)
            if cl and cr:
                eyes = (cl[0], (cl[1] + cr[1]) / 2, cr[0])
            rep['blinkBox'] = c[2]
    if not eyes:
        rep['issues'].append('找不到眼睛（閉眼圖跟基本圖幾乎一樣）')
        eyes = (438, 524, 590)
    # mouth: union of talk differences
    talk = np.zeros(base.shape[:2], bool)
    for fr in ('talk1', 'talk2', 'talk3'):
        if fr in imgs:
            m = blocks(diff_mask(imgs[fr], base), n)
            if not m.any():
                rep['issues'].append(f'{fr} 跟基本圖幾乎一樣，嘴巴沒有改到')
            talk |= np.kron(m, np.ones((n, n), bool))[: talk.shape[0], : talk.shape[1]]
    mc = centroid(blocks(talk, n, 0.5), n)
    mouth = (mc[0], mc[1]) if mc else (512, 656)
    if mc:
        tb = list(mc[2])
        # Talk frames sometimes redraw the eyes too; the mouth patch starts below the eyes so
        # the blink still shows while talking (robots keep their narrow mouth column).
        if sex != 'r' and rep.get('blinkBox') and tb[1] < rep['blinkBox'][3]:
            tb[1] = min(rep['blinkBox'][3], tb[3] - n)
        rep['talkBox'] = tb
    # change outside the eye and mouth areas = the edit touched hair, clothes or moved the figure
    for fr in ('blink', 'talk1', 'talk2', 'talk3'):
        if fr not in imgs:
            continue
        d = blocks(diff_mask(imgs[fr], base), n)
        allowed = np.zeros_like(d)
        for box in (rep.get('blinkBox'), rep.get('talkBox')):
            if box:
                x0, y0, x1, y1 = (v // n for v in box)
                allowed[max(0, y0 - 3): y1 + 6, max(0, x0 - 3): x1 + 3] = True
        stray = (d & ~allowed).sum() / d.size
        if stray > 0.004:
            rep['issues'].append(f'{fr} 在眼睛和嘴巴以外也有改動（約 {stray * 100:.1f}% 的畫面）')
    # normalise: eyes onto the template anchors
    dist = eyes[2] - eyes[0]
    s = EYE_DIST / dist
    ex, ey = (eyes[0] + eyes[2]) / 2, eyes[1]
    tx, ty = (EYE_L[0] + EYE_R[0]) / 2 - ex * s, EYE_L[1] - ey * s
    if sex == 'r':
        # Robot 'eyes' are kaomoji glyphs, so their spacing says nothing about head size:
        # keep the artist's framing and only scale the canvas down.
        s, tx, ty = OUT / 1024, 0.0, 0.0
    rep['measured'] = {'eyeL': [round(eyes[0]), round(eyes[1])], 'eyeR': [round(eyes[2]), round(eyes[1])], 'mouth': [round(mouth[0]), round(mouth[1])]}
    rep['scale'] = round(s * 1024 / OUT, 3)        # relative to the 1024 template
    if sex != 'r' and not 0.6 < rep['scale'] < 1.6:
        rep['issues'].append(f'頭的大小跟模板差很多（縮放 {rep["scale"]}）')
    tilt = abs(rep['measured']['eyeL'][1] - rep['measured']['eyeR'][1])
    mx = mouth[0] - ex
    if abs(mx) > 25:
        rep['issues'].append(f'嘴巴沒有在兩眼中間（偏 {mx:.0f}px），臉可能是側的')

    def place(arr: np.ndarray) -> Image.Image:
        im = Image.fromarray(key_magenta(arr).astype(np.uint8), 'RGBA')
        # premultiply-safe resize via affine: output pixel (u,v) <- input ((u - tx)/s, (v - ty)/s)
        return im.transform((OUT, OUT), Image.AFFINE, (1 / s, 0, -tx / s, 0, 1 / s, -ty / s), resample=Image.BICUBIC)

    out_dir.mkdir(parents=True, exist_ok=True)
    placed = {fr: place(a) for fr, a in imgs.items()}
    placed['base'].save(out_dir / f'{stem}_base.webp', 'WEBP', quality=88, method=6)
    rep['patches'] = {}
    b = np.asarray(placed['base']).astype(int)
    for fr in ('blink', 'talk1', 'talk2', 'talk3'):
        if fr not in placed:
            continue
        a = np.asarray(placed[fr]).astype(int)
        d = np.abs(a - b).sum(2) > 40
        # patch box = the eye or mouth area of this frame (stray edits elsewhere are ignored)
        src_box = rep.get('blinkBox' if fr == 'blink' else 'talkBox')
        if not src_box:
            continue
        x0, y0, x1, y1 = [v * s + (tx if i % 2 == 0 else ty) for i, v in enumerate(src_box)]
        pad = 6
        x0, y0 = max(0, int(x0) - pad), max(0, int(y0) - pad)
        x1, y1 = min(OUT, int(x1) + pad), min(OUT, int(y1) + pad + (10 if fr == 'talk2' else 4))
        if fr != 'blink' and sex != 'r' and 'blink' in rep['patches']:
            y0 = max(y0, rep['patches']['blink'][3])
        # grow the box to cover every changed pixel inside a generous face window
        ys, xs = np.where(d[y0:y1, x0:x1])
        placed[fr].crop((x0, y0, x1, y1)).save(out_dir / f'{stem}_{fr}.webp', 'WEBP', quality=88, method=6)
        rep['patches'][fr] = [x0, y0, x1, y1]
    rep.update({'sex': sex, 'culture': CULTURE.get(cult, 0), 'dept': DEPT.get(dept, 0), 'cultureCode': cult, 'deptCode': dept})
    return rep


def main():
    src, dst = Path(sys.argv[1]), Path(sys.argv[2])
    groups: dict = {}
    for p in sorted(src.iterdir()):
        m = NAME.match(p.name)
        if m:
            stem = '_'.join(m.group(i).lower() for i in range(1, 5))
            groups.setdefault(stem, {})[m.group(5).lower()] = p
    reports = [process(stem, files, dst) for stem, files in sorted(groups.items())]
    manifest = [{k: r[k] for k in ('id', 'stem', 'sex', 'culture', 'dept', 'patches', 'scale')} for r in reports if 'patches' in r]
    (dst / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=1))
    (dst / 'report.json').write_text(json.dumps(reports, ensure_ascii=False, indent=1))
    for r in reports:
        print(r['stem'], 'scale', r.get('scale'), r.get('measured'), '; '.join(r['issues']) or 'OK')


if __name__ == '__main__':
    main()
