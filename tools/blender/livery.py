"""
Orbital Dawn: the look every ship, building and vehicle shares.

NASA-punk: real flight hardware in daily use. Broad matte white covers with thin
shadow gaps over a dark structure, quilted blankets and gold foil where it gets hot
or cold, one orange band, stencilled names, yellow only on what a hand takes hold of.
The scripts fill their own material tables from `paint()`, so a white is the same
white on the ark, the lander and a landing pad.
"""

import math

import bmesh

from common import Vector, link, mat, mesh_obj, srgb

M = {}


def paint(table):
    """The shared paints, put into a script's material table (whichever names it uses)."""
    white, dark = srgb(0xe4e1da), srgb(0x3a3d41)
    M.update(
        white=mat('White', white, rough=0.6), grey=mat('Grey', srgb(0x9c9e9f), metal=0.1, rough=0.6),
        dark=mat('Dark', dark, metal=0.15, rough=0.6), seam=mat('Seam', srgb(0x1d1f22), metal=0.1, rough=0.7),
        orange=mat('Decal', srgb(0xdc6418), rough=0.55), red2=mat('RedPaint', srgb(0xac2a1e), rough=0.55),
        blue=mat('PumpBlue', srgb(0x204f8c), rough=0.55), yellow=mat('Yellow', srgb(0xe0aa20), rough=0.55),
        steel=mat('Steel', srgb(0xadb0b2), metal=0.85, rough=0.4), truss=mat('Truss', srgb(0xb4b6b6), metal=0.35, rough=0.5),
        foil=mat('Foil', srgb(0xc99a3c), metal=1.0, rough=0.3), quilt=mat('Quilt', srgb(0xe2dfd7), rough=0.9),
        radiator=mat('Radiator', srgb(0xe9e6de), metal=0.05, rough=0.65))
    table.update(M)
    return table


# ── covers ────────────────────────────────────────────────────────────────

def cover(a, b, c, d, m=None, t=0.006, edge=0.004, gap=0.002, name='Cover'):
    """
    A flat cover over the quad a b c d (counter-clockwise from outside): it stands `t` proud with
    chamfered edges, and stops `gap` short of the quad's sides, so the structure shows between covers.
    """
    q = [Vector(p) for p in (a, b, c, d)]
    n = (q[2] - q[0]).cross(q[3] - q[1]).normalized()

    def inset(k):
        out = []
        for i, p in enumerate(q):
            u, v = q[i - 1] - p, q[(i + 1) % 4] - p
            s = max(0.2, u.normalized().cross(v.normalized()).length)
            out.append(p + u.normalized() * min(k / s, u.length * 0.45) + v.normalized() * min(k / s, v.length * 0.45))
        return out
    bm = bmesh.new()
    lo = [bm.verts.new(p) for p in inset(gap)]
    mid = [bm.verts.new(p + n * (t - edge * 0.6)) for p in inset(gap)]
    hi = [bm.verts.new(p + n * t) for p in inset(gap + edge)]
    bm.faces.new(hi)
    for r, s in ((lo, mid), (mid, hi)):
        for i in range(4):
            j = (i + 1) % 4
            bm.faces.new((r[i], r[j], s[j], s[i]))
    return link(mesh_obj(name, bm), m or M['white'], smooth_angle=20)


def skin(rings, m=None, base=None, widths=None, cap=True, **kw):
    """
    Covers over a dark body lofted through `rings` (lists of points going round, counter-clockwise
    seen from above, bottom ring first). `widths`: the widest a cover may be on each level.
    """
    rings = [[Vector(p) for p in r] for r in rings]
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in r] for r in rings]
    n = len(rings[0])
    for a, b in zip(vs, vs[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
    if cap:
        bm.faces.new(vs[-1])
    link(mesh_obj('Body', bm), base or M['dark'], smooth_angle=20)
    for k, (lo, hi) in enumerate(zip(rings, rings[1:])):
        wide = widths[k] if widths else 1e9
        if not wide:
            continue
        for i in range(n):
            j = (i + 1) % n
            c = max(1, round((lo[j] - lo[i]).length / wide))
            for q in range(c):
                cover(lo[i].lerp(lo[j], q / c), lo[i].lerp(lo[j], (q + 1) / c), hi[i].lerp(hi[j], (q + 1) / c), hi[i].lerp(hi[j], q / c), m, **kw)


def plan(sx, sy, c, x=0.0, y=0.0, z=0.0):
    """Rectangle with cut corners, going round counter-clockwise from the front left (front is -Y)."""
    a, b = sx / 2, sy / 2
    return [(x + u, y + v, z) for u, v in ((-a + c, -b), (a - c, -b), (a, -b + c), (a, b - c), (a - c, b), (-a + c, b), (-a, b - c), (-a, -b + c))]


def hall(sx, sy, sz, x=0.0, y=0.0, z=0.02, wide=0.13, c=0.022, eave=0.026, band=True, m=None, roof=None):
    """
    A pressurised or plain hall in the common style: footprint sx × sy, its covers' faces exactly on
    that footprint and its roof at z + sz (so doors, windows and roof plant can be placed by size).
    """
    t = 0.005
    p = lambda inset, zz: plan(sx - 2 * inset, sy - 2 * inset, c, x, y, zz)
    top = z + sz - t
    skin([p(t + 0.004, z), p(t + 0.004, z + 0.022), p(t, z + 0.024), p(t, top - eave), p(t + eave * 0.8, top)], m,
         widths=[0, 0, wide, wide * 1.4], t=t, edge=0.003, gap=0.0018)
    r = p(t + eave * 0.8, top)
    cover(*[(px, py, top) for px, py in ((r[7][0], r[0][1]), (r[2][0], r[0][1]), (r[2][0], r[4][1]), (r[7][0], r[4][1]))], roof or M['grey'], t=t, edge=0.003, gap=0.004)
    if band:
        belt(sx, sy, c, z + sz - eave - 0.026, 0.014, x, y)


def belt(sx, sy, c, z, h, x=0.0, y=0.0, m=None, out=0.0009):
    """A painted band right round a hall."""
    bm = bmesh.new()
    lo, hi = ([bm.verts.new(p) for p in plan(sx + 2 * out, sy + 2 * out, c, x, y, zz)] for zz in (z, z + h))
    for i in range(8):
        bm.faces.new((lo[i], lo[(i + 1) % 8], hi[(i + 1) % 8], hi[i]))
    return link(mesh_obj('Belt', bm), m or M['orange'], smooth_angle=20)


# ── stencils ──────────────────────────────────────────────────────────────

# Block capitals with cut corners, as strokes on a grid 4 wide and 6 high ("x y" pairs, ',' between strokes).
_O = '10 01 05 16 36 45 41 30 10'
LETTERS = {
    'A': '00 05 16 36 45 40, 03 43', 'B': '00 06 36 45 44 33 42 41 30 00, 03 33', 'C': '41 30 10 01 05 16 36 45', 'D': '00 06 26 44 42 20 00',
    'E': '40 00 06 46, 03 33', 'F': '00 06 46, 03 33', 'G': '45 36 16 05 01 10 40 43 23', 'H': '00 06, 40 46, 03 43', 'I': '20 26', 'J': '01 10 30 41 46',
    'K': '00 06, 46 03 40', 'L': '06 00 40', 'M': '00 06 23 46 40', 'N': '00 06 40 46', 'O': _O, 'P': '00 06 36 45 44 33 03', 'Q': _O + ', 22 40',
    'R': '00 06 36 45 44 33 03, 23 40', 'S': '01 10 30 41 42 33 13 04 05 16 36 45', 'T': '20 26, 06 46', 'U': '06 01 10 30 41 46', 'V': '06 20 46',
    'W': '06 10 23 30 46', 'X': '00 46, 06 40', 'Y': '06 23 46, 23 20', 'Z': '06 46 00 40', '0': _O, '1': '15 26 20', '2': '05 16 36 45 44 00 40',
    '3': '05 16 36 45 44 33 42 41 30 10 01, 13 33', '4': '30 36 02 42', '5': '46 06 03 33 42 41 30 00', '6': '45 36 16 05 01 10 30 41 42 33 03',
    '7': '06 46 10', '8': _O + ', 03 43', '9': '01 10 30 41 45 36 16 05 04 13 43', '-': '13 33', '/': '00 46',
}


def stencil(text, h=0.03, m=None, bend=0.0, at=(0, 0, 0), centre=True, bold=0.95):
    """
    Painted lettering facing -Y at the origin (put it on a wall with kit.on or common.placed), `h` tall.
    `bend`: the radius of the upright drum it is painted on.
    """
    k = h / (6 + bold)
    pitch = 5.5
    x = -(len(text) * pitch - (pitch - 4)) / 2 if centre else bold / 2
    bm = bmesh.new()

    def vert(px, py):
        u, v = px * k + at[0], (py - 3) * k + at[2]
        if bend:
            a = u / bend
            return bm.verts.new((bend * math.sin(a), at[1] + bend * (1 - math.cos(a)), v))
        return bm.verts.new((u, at[1], v))
    for ch in text:
        for stroke in LETTERS.get(ch, '').split(','):
            pts = [(int(q[0]), int(q[1])) for q in stroke.split()]
            for i, ((ax, ay), (bx, by)) in enumerate(zip(pts, pts[1:])):
                L = math.hypot(bx - ax, by - ay)
                dx, dy = (bx - ax) / L * bold / 2, (by - ay) / L * bold / 2
                # Square ends; at a bend, just enough overlap to close the corner.
                e0, e1 = 1.0 if i == 0 else 0.42, 1.0 if i == len(pts) - 2 else 0.42
                ax, ay, bx2, by2 = ax - dx * e0 + x, ay - dy * e0, bx + dx * e1 + x, by + dy * e1
                bm.faces.new([vert(*q) for q in ((ax + dy, ay - dx), (bx2 + dy, by2 - dx), (bx2 - dy, by2 + dx), (ax - dy, ay + dx))])
        x += pitch
    return link(mesh_obj('Stencil', bm), m or M['seam'], smooth_angle=180)


# ── curved covers ─────────────────────────────────────────────────────────

def curved(f, u0, u1, v0, v1, su=3, sv=1, m=None, t=0.005, gap=0.002, name='Cover'):
    """
    A cover bent over a curved body: f(u, v, out) is the point `out` above the body. It is su × sv
    flat pieces with a skirt down to the body, and stops `gap` (a length) short of its limits.
    """
    um, vm, e = (u0 + u1) / 2, (v0 + v1) / 2, 1e-4
    ku = gap * e / max(1e-9, (Vector(f(um + e, vm, 0)) - Vector(f(um, vm, 0))).length)
    kv = gap * e / max(1e-9, (Vector(f(um, vm + e, 0)) - Vector(f(um, vm, 0))).length)
    u0, u1, v0, v1 = u0 + ku, u1 - ku, v0 + kv, v1 - kv
    bm = bmesh.new()
    at = lambda i, j, out: f(u0 + (u1 - u0) * i / su, v0 + (v1 - v0) * j / sv, out)
    top = [[bm.verts.new(at(i, j, t)) for j in range(sv + 1)] for i in range(su + 1)]
    for i in range(su):
        for j in range(sv):
            bm.faces.new((top[i][j], top[i + 1][j], top[i + 1][j + 1], top[i][j + 1]))
    rim = [(i, 0) for i in range(su)] + [(su, j) for j in range(sv)] + [(i, sv) for i in range(su, 0, -1)] + [(0, j) for j in range(sv, 0, -1)]
    low = [bm.verts.new(at(i, j, 0)) for i, j in rim]
    for k, (i, j) in enumerate(rim):
        i2, j2 = rim[(k + 1) % len(rim)]
        bm.faces.new((top[i][j], low[k], low[(k + 1) % len(rim)], top[i2][j2]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # An open sheet has no inside to tell them by: the top must look away from the body.
    bm.normal_update()
    c = bm.faces[:][0]
    if c.normal.dot(Vector(f(um, vm, 1)) - Vector(f(um, vm, 0))) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    return link(mesh_obj(name, bm), m or M['white'], smooth_angle=35)


def drum_covers(r, z0, z1, n, rows=1, phase=0.0, sub=3, skip=(), m=None, axis=lambda x, y, z: (x, y, z), **kw):
    """Covers round an upright drum of radius r (`axis` turns the frame, for drums lying down)."""
    f = lambda a, z, out: axis((r + out) * math.cos(a), (r + out) * math.sin(a), z)
    for k in range(rows):
        for i in range(n):
            if (k, i) not in skip:
                curved(f, phase + i / n * math.tau, phase + (i + 1) / n * math.tau, z0 + (z1 - z0) * k / rows, z0 + (z1 - z0) * (k + 1) / rows, sub, 1, m, **kw)


def dome_covers(r, z, squash, n, levels, phase=0.0, sub=3, m=None, **kw):
    """Gores over a dome sitting at height z; `levels` are the elevations (radians) the rows part at."""
    f = lambda a, e, out: ((r + out) * math.cos(e) * math.cos(a), (r + out) * math.cos(e) * math.sin(a), z + (r + out) * math.sin(e) * squash)
    for k, (e0, e1) in enumerate(zip(levels, levels[1:])):
        c = n if e1 < 0.9 else n // 2
        for i in range(c):
            curved(f, phase + i / c * math.tau, phase + (i + 1) / c * math.tau, e0, e1, sub * n // c, 3, m, **kw)
