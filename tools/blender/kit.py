"""
Orbital Dawn: the fittings every ground building shares (doors, windows, railings,
ladders, pipework, fans, tanks, sandbags, rocks), so scale and detail match.

Blender axes, Z up; "front" is -Y. One unit is about 60 m; fittings are drawn
about twice life size so they still read from the base view. Uses the material
table M that buildings.py fills.
"""

import math
import random

from common import *  # noqa: F401,F403
from livery import cover, hall, plan, skin, stencil  # noqa: F401

M = {}
R = random.Random(11)


# ── basic parts ───────────────────────────────────────────────────────────

def vcyl(name, r, h, x=0, y=0, z=0, sides=16, r2=None, m=None, bevel=0.0):
    """Upright cylinder standing on z."""
    return link(cyl(name, r, h, sides, loc=(x, y, z + h / 2), r2=r2), m or M['grey'], bevel=bevel)


def hcyl(name, r, length, x=0, y=0, z=0, axis='X', sides=16, m=None, bevel=0.0):
    """Lying cylinder centred at (x, y, z) along X or Y."""
    rot = (0, math.pi / 2, 0) if axis == 'X' else (math.pi / 2, 0, 0)
    return link(cyl(name, r, length, sides, loc=(x, y, z), rot=rot), m or M['grey'], bevel=bevel)


def blk(name, sx, sy, sz, x=0, y=0, z=0, m=None, bevel=0.0, rz=0.0):
    """Box standing on z."""
    o = box(name, (sx, sy, sz), (x, y, z + sz / 2))
    o.rotation_euler = (0, 0, rz)
    return link(o, m or M['grey'], bevel=bevel)


def dome(name, r, x=0, y=0, z=0, m=None, seg=28, squash=1.0):
    n = seg // 4
    o = lathe(name, [(r * math.cos(k / n * math.pi / 2), r * math.sin(k / n * math.pi / 2)) for k in range(n)] + [(r * 0.02, r)], seg, cap_bottom=False)
    o.location = (x, y, z)
    o.scale = (1, 1, squash)
    return link(o, m, smooth_angle=60)


def post(name, a, b, r=0.008, m=None, sides=6):
    return link(strut(name, a, b, r, sides), m or M['dark'])


def lamp_box(name, x, y, z, m=None, s=0.018):
    """A bare glowing block (tower beacons, strips)."""
    return link(box(name, (s, s, s), (x, y, z)), m or M['warm'])


def light(name, x, y, z, m=None, s=0.018):
    """Bulkhead lamp: glowing lens in a dark housing."""
    k = s * 0.75
    link(box(name, (k, k, k), (x, y, z)), m or M['warm'])
    link(box(name + 'Top', (k * 1.5, k * 1.5, k * 0.35), (x, y, z + k * 0.6)), M['dark'])


def beacon(x, y, z, r=0.014, m=None):
    vcyl('BeaconBase', r * 0.8, r * 0.7, x, y, z, 8, m=M['dark'])
    link(sphere('Beacon', r, (x, y, z + r * 1.3), 10, 6), m or M['red'], smooth_angle=80)


# ── openings: made facing -Y at the origin; `on` puts them on a wall ──────

def on(loc, out):
    return placed(matrix=facing(loc, out))


def window(loc, out, w=0.05, h=0.028, m=None):
    """Framed window with a glowing pane set back in it."""
    with on(loc, out):
        link(box('Pane', (w, 0.004, h), (0, -0.001, 0)), m or M['warm'])
        t = 0.005
        for s in (-1, 1):
            link(box('WinV', (t, 0.010, h + 2 * t), (s * (w + t) / 2, -0.003, 0)), M['dark'])
            link(box('WinH', (w, 0.010, t), (0, -0.003, s * (h + t) / 2)), M['dark'])
        if w > 0.045:
            link(box('Mullion', (0.003, 0.007, h), (0, -0.002, 0)), M['dark'])


def door(loc, out, w=0.05, h=0.07, m=None, lamp=True, steps=0):
    """Pressure hatch: white leaf with cut corners in a dark seal, yellow handle, small port, a lamp over it. `loc` is the sill."""
    with on(loc, out):
        t, c = 0.007, w * 0.2
        frame = lambda k, y: [(px, y, pz + h / 2) for px, pz, _ in plan(w + 2 * k, h + 2 * k, c + k * 0.6)]
        for k, y0, y1, mm in ((t, 0.004, -0.009, M['orange']), (0.002, 0.0, -0.0105, M['dark']), (-0.003, 0.0, -0.013, m or M['white'])):
            bm = bmesh.new()
            back, front, face = ([bm.verts.new(p) for p in frame(q, y)] for q, y in ((k, y0), (k, y1 + 0.002), (k - 0.002, y1)))
            bm.faces.new(face)
            for r0, r1 in ((back, front), (front, face)):
                for i in range(8):
                    bm.faces.new((r0[i], r0[(i + 1) % 8], r1[(i + 1) % 8], r1[i]))
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            link(mesh_obj('Hatch', bm), mm, smooth_angle=20)
        link(box('Port', (w * 0.36, 0.004, h * 0.16), (0, -0.0125, h * 0.74)), M['cool'])
        link(box('Handle', (w * 0.5, 0.004, h * 0.05), (0, -0.0155, h * 0.42)), M['yellow'])
        if lamp:
            lamp_box('DoorLamp', 0, -0.013, h + 0.018, M['warm'], 0.010)
        for k in range(steps):
            blk('Step', w * 1.2, 0.02, 0.008, y=-0.018 - k * 0.018, z=-0.012 * (k + 1), m=M['grating'])


def shutter(loc, out, w, h, m=None, lit=False):
    """Vehicle door: ribbed roller shutter in a hazard-striped frame."""
    with on(loc, out):
        n = max(5, int(h / 0.018))
        blk('Back', w, 0.004, h, m=M['warmGlass'] if lit else M['dark'])
        for k in range(n):
            if lit and k < n * 0.45:
                continue
            blk('Slat', w, 0.010, h / n * 0.72, z=h * k / n, m=m or M['white'], bevel=0.002)
        for s in (-1, 1):
            blk('Jamb', 0.014, 0.022, h + 0.012, x=s * (w / 2 + 0.007), m=M['dark'], bevel=0.002)
            blk('Bollard', 0.010, 0.010, 0.035, x=s * (w / 2 + 0.007), y=-0.05, z=-0.0, m=M['yellow'])
        blk('Head', w + 0.03, 0.026, 0.016, z=h, m=M['dark'], bevel=0.003)
        for s in (-1, 1):
            lamp_box('Lamp', s * w * 0.3, -0.018, h + 0.006, M['warm'], 0.010)


def louvre(loc, out, w, h, n=5):
    """Air grille."""
    with on(loc, out):
        link(box('Grille', (w, 0.004, h), (0, 0, 0)), M['seam'])
        for k in range(n):
            o = box('Vane', (w, 0.010, h / n * 0.45), (0, -0.004, -h / 2 + h * (k + 0.5) / n))
            o.rotation_euler = (0.6, 0, 0)
            link(o, M['grey'])
        for s in (-1, 1):
            link(box('GrilleV', (0.005, 0.012, h), (s * w / 2, -0.003, 0)), M['dark'])


def panel_box(loc, out, w=0.035, h=0.05, d=0.016):
    """Electrical cabinet on a wall, with a status light."""
    with on(loc, out):
        link(box('Cabinet', (w, d, h), (0, -d / 2, 0)), M['grey'], bevel=0.002)
        link(box('CabDoor', (w * 0.8, 0.003, h * 0.82), (0, -d - 0.0005, 0)), M['white'])
        lamp_box('CabLed', w * 0.25, -d - 0.002, h * 0.3, M['cool'], 0.004)


# ── access: railings, ladders, platforms ──────────────────────────────────

def rail(points, h=0.028, closed=False, m=None, r=0.0016):
    """Handrail with posts along a level line of points."""
    pts = [Vector(p) for p in points]
    if closed:
        pts.append(pts[0])
    up = Vector((0, 0, h))
    mm = m or M['yellow']
    for a, b in zip(pts, pts[1:]):
        L = (b - a).length
        n = max(1, round(L / 0.07))
        post('RailTop', a + up, b + up, r, mm, 4)
        post('RailMid', a + up * 0.5, b + up * 0.5, r * 0.8, mm, 4)
        for k in range(n + (0 if closed else 1)):
            p = a.lerp(b, k / n)
            post('RailPost', p, p + up, r, mm, 4)


def roof_rail(x0, x1, y0, y1, z, **kw):
    rail([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], closed=True, **kw)


def ladder(a, b, out=(0, -1, 0), w=0.018, cage=True):
    """Caged ladder from a up to b, standing off the wall on the `out` side."""
    a, b, o = Vector(a), Vector(b), Vector(out).normalized()
    side = (b - a).cross(o).normalized() * (w / 2)
    off = o * 0.008
    for s in (-1, 1):
        post('LadderRail', a + side * s + off, b + side * s + off, 0.0014, M['yellow'], 4)
    L = (b - a).length
    for k in range(1, int(L / 0.018)):
        p = a.lerp(b, k * 0.018 / L) + off
        post('Rung', p - side, p + side, 0.001, M['yellow'], 3)
    if cage and L > 0.12:
        k = 0.06
        while k < L:
            p = a.lerp(b, k / L) + off
            q = [p - side * 1.3, p - side * 1.3 + o * 0.016, p + side * 1.3 + o * 0.016, p + side * 1.3]
            for u, v in zip(q, q[1:]):
                post('Cage', u, v, 0.0009, M['yellow'], 3)
            k += 0.04


def deck(x, y, z, sx, sy, legs=True, rails=True):
    """Grated platform on legs, with railings."""
    blk('Deck', sx, sy, 0.006, x, y, z - 0.006, m=M['grating'])
    c = [(x - sx / 2, y - sy / 2), (x + sx / 2, y - sy / 2), (x + sx / 2, y + sy / 2), (x - sx / 2, y + sy / 2)]
    if legs:
        for cx, cy in c:
            post('DeckLeg', (cx, cy, 0), (cx, cy, z), 0.004, M['dark'], 4)
    if rails:
        rail([(cx, cy, z) for cx, cy in c], closed=True)


# ── plant ─────────────────────────────────────────────────────────────────

def flange(p, axis, r, m=None):
    """Bolted flange pair on a pipe at p."""
    d = Vector(axis).normalized()
    for s in (-1, 1):
        o = cyl('Flange', r * 1.6, r * 0.45, 8)
        o.matrix_basis = Matrix.Translation(Vector(p) + d * s * r * 0.3) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        link(o, m or M['dark'])


def pipe(points, r=0.008, m=None, flanges=True, sides=6):
    """Pipe through the points with elbows, flanged at the ends."""
    mm = m or M['steel']
    sweep('Pipe', points, r, mm, sides)
    if flanges:
        for a, b in ((points[0], points[1]), (points[-1], points[-2])):
            d = (Vector(b) - Vector(a)).normalized()
            flange(Vector(a) + d * r * 1.2, d, r)


def valve(p, r=0.008, up=(0, 0, 1)):
    """Valve body with a hand wheel."""
    p, u = Vector(p), Vector(up).normalized()
    link(sphere('ValveBody', r * 1.7, p, 6, 4), M['dark'])
    post('Stem', p, p + u * r * 4, r * 0.35, M['steel'], 5)
    o = lathe('HandWheel', [(r * 2.1, -r * 0.2), (r * 2.1, r * 0.2), (r * 1.5, r * 0.2)], 8, cap_top=False, cap_bottom=False)
    o.matrix_basis = Matrix.Translation(p + u * r * 4) @ u.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    link(o, M['red2'])


def pump(x, y, z=0, rz=0.0, s=1.0):
    """Motor and pump on a skid."""
    with placed((x, y, z), rz, scale=s):
        blk('Skid', 0.09, 0.035, 0.008, m=M['dark'])
        hcyl('Motor', 0.014, 0.04, x=0.018, z=0.026, m=M['blue'], sides=12, bevel=0.002)
        for k in range(2):
            hcyl('MotorFin', 0.016, 0.003, x=0.010 + k * 0.016, z=0.026, m=M['blue'], sides=12)
        hcyl('Coupling', 0.006, 0.02, x=-0.01, z=0.026, m=M['steel'], sides=8)
        hcyl('Volute', 0.017, 0.016, x=-0.027, z=0.026, m=M['grey'], sides=14, bevel=0.002)
        vcyl('Outlet', 0.007, 0.03, x=-0.027, z=0.036, sides=8, m=M['grey'])


def fan(x, y, z, r=0.04, h=0.022, blades=5, m=None):
    """Cooling fan in a shroud, blades and guard visible from above."""
    link(lathe('Shroud', [(r * 1.12, 0), (r, h * 0.5), (r * 1.08, h), (r * 0.94, h * 0.6), (r * 0.94, 0)], 14, cap_top=False, cap_bottom=False), m or M['grey']).location = (x, y, z)
    vcyl('FanFloor', r * 0.95, h * 0.1, x, y, z, 14, m=M['seam'])
    vcyl('FanHub', r * 0.22, h * 0.6, x, y, z, 8, m=M['dark'])
    for k in range(blades):
        a = k / blades * math.tau
        o = box('FanBlade', (r * 0.72, r * 0.3, 0.002), (x + r * 0.52 * math.cos(a), y + r * 0.52 * math.sin(a), z + h * 0.45), (0.45, 0, a))
        link(o, M['steel'])
    for a in (0, math.pi / 2):
        d = Vector((math.cos(a), math.sin(a), 0)) * r * 1.05
        c = Vector((x, y, z + h))
        post('Guard', c - d, c + d, 0.0014, M['dark'], 3)


def hvac(x, y, z, sx=0.12, sy=0.09, sz=0.05, rz=0.0, fans=1):
    """Rooftop air handler: louvred box with fans, on feet."""
    with placed((x, y, z), rz):
        for u in (-1, 1):
            blk('Foot', 0.008, sy, 0.008, x=u * sx * 0.4, m=M['dark'])
        blk('Unit', sx, sy, sz, z=0.008, m=M['white'], bevel=0.004)
        louvre((0, -sy / 2, 0.008 + sz / 2), (0, -1, 0), sx * 0.7, sz * 0.6, 4)
        for k in range(fans):
            fx = (k - (fans - 1) / 2) * sx / fans
            fan(fx, 0, sz + 0.008, min(sy, sx / fans) * 0.38, 0.012)


def vent(x, y, z, h=0.06, r=0.012):
    vcyl('Vent', r, h, x, y, z, 10, m=M['steel'])
    vcyl('VentRing', r * 1.5, 0.004, x, y, z, 10, m=M['dark'])
    link(lathe('VentCap', [(r * 1.7, 0), (r * 1.5, r * 0.5), (0, r * 1.2)], 10), M['grey']).location = (x, y, z + h)


def around(r, lo=9, hi=24):
    """Sides a round thing needs at this radius."""
    return max(lo, min(hi, int(8 + r * 150)))


def vtank(name, r, h, x, y, z=0, m=None, ladder_at=None, band=None, legs=0):
    """Upright vessel: dished ends, girth rings, manway, relief valve, optional legs, ladder and colour band."""
    mm = m or M['white']
    lift = 0.035 if legs else 0.0
    e = r * 0.32
    prof = [(r * 0.5, 0), (r * 0.86, e * 0.35), (r, e), (r, h - e), (r * 0.86, h - e * 0.35), (r * 0.5, h), (r * 0.02, h + e * 0.12)]
    link(lathe(name, prof, around(r)), mm, smooth_angle=50).location = (x, y, z + lift)
    for k in range(legs):
        a = k / legs * math.tau + math.pi / 4
        post('TankLeg', (x + r * 0.85 * math.cos(a), y + r * 0.85 * math.sin(a), z), (x + r * 0.85 * math.cos(a), y + r * 0.85 * math.sin(a), z + lift + e), 0.006, M['dark'], 6)
    n = max(2, round((h - 2 * e) / 0.1))
    for k in range(n + 1):
        zz = z + lift + e + (h - 2 * e) * k / n
        link(lathe('Girth', [(r, -0.003), (r + 0.003, 0), (r, 0.003)], around(r), cap_top=False, cap_bottom=False), M['grey']).location = (x, y, zz)
    if band:
        link(lathe('Band', [(r + 0.0012, 0), (r + 0.0012, 0.018)], around(r), cap_top=False, cap_bottom=False), band).location = (x, y, z + lift + h * 0.62)
    vcyl('Nozzle', 0.008, 0.02, x, y, z + lift + h, 8, m=M['steel'])
    if r > 0.04:
        valve((x + r * 0.35, y, z + lift + h + 0.004), 0.004)
    if ladder_at is not None:
        o = Vector((math.cos(ladder_at), math.sin(ladder_at), 0))
        ladder(Vector((x, y, z)) + o * r, Vector((x, y, z + lift + h)) + o * r, o)
        n = 10
        ring = [(x + r * 0.8 * math.cos(k / n * math.tau), y + r * 0.8 * math.sin(k / n * math.tau), z + lift + h - e * 0.3) for k in range(n)]
        rail(ring, 0.022, closed=True)


def htank(name, r, L, x, y, z, axis='Y', m=None, band=None):
    """Lying vessel on two saddles with dished ends and girth rings; z is the axis height."""
    with placed((x, y, z), 0 if axis == 'X' else math.pi / 2):
        e = r * 0.4
        prof = [(r * 0.5, -L / 2), (r * 0.88, -L / 2 + e * 0.35), (r, -L / 2 + e), (r, L / 2 - e), (r * 0.88, L / 2 - e * 0.35), (r * 0.5, L / 2)]
        o = lathe(name, prof, around(r))
        o.rotation_euler = (0, math.pi / 2, 0)
        link(o, m or M['white'], smooth_angle=50)
        for k in (-1, 0, 1):
            g = lathe('Girth', [(r, -0.003), (r + 0.003, 0), (r, 0.003)], around(r), cap_top=False, cap_bottom=False)
            g.rotation_euler = (0, math.pi / 2, 0)
            g.location = (k * (L / 2 - e), 0, 0)
            link(g, band if band and k == 0 else M['grey'])
        for s in (-1, 1):
            blk('Saddle', 0.02, r * 1.7, z - r * 0.55, x=s * L * 0.28, z=-z, m=M['dark'], bevel=0.002)
        vcyl('Man', r * 0.3, r * 0.35, x=L * 0.12, z=r * 0.9, sides=10, m=M['steel'])


def sphere_tank(name, r, x, y, z, m=None, legs=6, band=None):
    """Spherical pressure vessel on legs, with cross-bracing, an equator ring, a stair and a top platform; z is the centre."""
    link(sphere(name, r, (x, y, z), 24, 13), m or M['white'], smooth_angle=60)
    link(lathe('Equator', [(r, -0.007), (r + 0.004, -0.006), (r + 0.004, 0.006), (r, 0.007)], 24, cap_top=False, cap_bottom=False), band or M['orange']).location = (x, y, z)
    c = [(x + r * 0.92 * math.cos(k / legs * math.tau), y + r * 0.92 * math.sin(k / legs * math.tau)) for k in range(legs)]
    for (ax, ay), (bx, by) in zip(c, c[1:] + c[:1]):
        post('Leg', (ax, ay, 0), (ax, ay, z), 0.007, M['grey'], 8)
        vcyl('LegFoot', 0.014, 0.006, ax, ay, 0, 8, m=M['dark'])
        post('Brace', (ax, ay, 0.012), (bx, by, z * 0.8), 0.0022, M['dark'], 4)
        post('Brace', (bx, by, 0.012), (ax, ay, z * 0.8), 0.0022, M['dark'], 4)
    # Stair spiralling up to the crown.
    n = 12
    pr = None
    for k in range(n + 1):
        t = k / n
        el, az = -0.1 + 1.45 * t, 1.0 + 2.4 * t
        p = Vector((x + (r + 0.008) * math.cos(el) * math.cos(az), y + (r + 0.008) * math.cos(el) * math.sin(az), z + (r + 0.008) * math.sin(el)))
        link(box('Tread', (0.018, 0.012, 0.002), p, (0, 0, az)), M['grating'])
        q = p + Vector((math.cos(az), math.sin(az), 0)) * 0.009
        post('StairPost', q, q + Vector((0, 0, 0.022)), 0.0012, M['yellow'], 3)
        if pr:
            post('StairRail', pr, q + Vector((0, 0, 0.022)), 0.0014, M['yellow'], 3)
        pr = q + Vector((0, 0, 0.022))
    vcyl('Crown', r * 0.22, 0.006, x, y, z + r - 0.002, 14, m=M['grating'])
    rail([(x + r * 0.22 * math.cos(k / 8 * math.tau), y + r * 0.22 * math.sin(k / 8 * math.tau), z + r + 0.003) for k in range(8)], 0.02, closed=True)
    valve((x, y, z + r + 0.008), 0.005)


def cable_tray(a, b, z):
    """Cables on a low tray between two ground points."""
    a, b = Vector((*a, z)), Vector((*b, z))
    d = (b - a).normalized()
    s = Vector((-d.y, d.x, 0))
    for k, m in ((-1, M['dark']), (0, M['orange']), (1, M['dark'])):
        post('Cable', a + s * k * 0.006, b + s * k * 0.006, 0.0026, m, 5)
    n = max(1, int((b - a).length / 0.05))
    for k in range(n + 1):
        p = a.lerp(b, k / n)
        blk('Tray', 0.004, 0.024, 0.004, p.x, p.y, z - 0.006, m=M['steel'], rz=math.atan2(d.y, d.x))


def crate(x, y, z=0, sx=0.07, sy=0.05, sz=0.045, m=None, rz=0.0):
    """Sealed cargo case: smooth lid and body either side of a dark belt, corner guards, a label."""
    with placed((x, y, z), rz):
        c = min(sx, sy) * 0.10
        for z0, z1, mm in ((0.0, 0.60, m or M['orange']), (0.70, 1.0, m or M['orange'])):
            up = z1 == 1.0
            r = [plan(sx, sy, c, z=sz * z0), plan(sx, sy, c, z=sz * z1 - (c * 0.5 if up else 0))] + ([plan(sx - c, sy - c, c, z=sz)] if up else [])
            bm = bmesh.new()
            vs = [[bm.verts.new(p) for p in q] for q in r]
            for a, b in zip(vs, vs[1:]):
                for i in range(8):
                    bm.faces.new((a[i], a[(i + 1) % 8], b[(i + 1) % 8], b[i]))
            bm.faces.new(vs[-1])
            link(mesh_obj('Case', bm), mm, smooth_angle=20)
        blk('Belt', sx * 0.95, sy * 0.93, sz * 0.12, z=sz * 0.59, m=M['dark'])
        for u in (-1, 1):
            blk('Latch', sx * 0.09, sy * 1.015, sz * 0.22, x=u * sx * 0.27, z=sz * 0.54, m=M['steel'])
            for v in (-1, 1):
                blk('Guard', sx * 0.10, sy * 0.12, sz * 0.16, x=u * sx * 0.455, y=v * sy * 0.45, m=M['dark'])
        if m is not M['white']:
            blk('Label', sx * 0.30, sy * 1.008, sz * 0.24, z=sz * 0.22, m=M['white'])


def dish_antenna(loc, r, tilt=1.1, az=0.0, m=None):
    """Parabolic antenna with ribs behind, feed on a tripod, yoke and pedestal head at loc."""
    with placed(loc, az):
        link(sphere('Yoke', r * 0.16, (0, 0, 0), 10, 6), M['dark'])
        with placed(matrix=Matrix.Rotation(tilt, 4, 'X') @ Matrix.Translation((0, 0, r * 0.16))):
            n = 6
            prof = [(r * k / n, r * 0.34 * (k / n) ** 2) for k in range(n + 1)]
            back = [(a, b - r * 0.03) for a, b in reversed(prof)]
            link(lathe('Dish', [(max(a, r * 0.01), b) for a, b in prof + back], 28, cap_top=False, cap_bottom=False), m or M['white'], smooth_angle=50)
            for k in range(8):
                a = k / 8 * math.tau
                pts = [(q * math.cos(a), q * math.sin(a), h - r * 0.06) for q, h in prof]
                sweep('Rib', [pts[0], pts[3], pts[6]], r * 0.018, M['truss'], 4, bend=r * 0.2)
            for k in range(3):
                a = k / 3 * math.tau + 0.3
                post('FeedLeg', (r * 0.72 * math.cos(a), r * 0.72 * math.sin(a), r * 0.18), (0, 0, r * 0.75), r * 0.014, M['truss'], 4)
            vcyl('Feed', r * 0.07, r * 0.13, z=r * 0.7, sides=10, r2=r * 0.045, m=M['foil'])


def lattice_tower(prefix, w, h, x=0, y=0, z=0, bays=6, r=0.006, taper=0.4, climb=True):
    """Tapering lattice mast with gusset plates and a ladder inside."""
    c = [(-w / 2, -w / 2), (w / 2, -w / 2), (w / 2, w / 2), (-w / 2, w / 2)]
    at = lambda i, t: (x + c[i][0] * (1 - taper * t), y + c[i][1] * (1 - taper * t), z + h * t)
    for i in range(4):
        post(f'{prefix}Leg', at(i, 0), at(i, 1), r, M['truss'], 6)
        blk(f'{prefix}Foot', r * 5, r * 5, r * 1.6, x + c[i][0], y + c[i][1], z, m=M['slab'], bevel=0.002)
    for k in range(bays):
        t0, t1 = k / bays, (k + 1) / bays
        for i in range(4):
            j = (i + 1) % 4
            post(f'{prefix}D', at(i, t0), at(j, t1), r * 0.42, M['truss'], 4)
            post(f'{prefix}E', at(j, t0), at(i, t1), r * 0.42, M['truss'], 4)
            post(f'{prefix}H', at(i, t1), at(j, t1), r * 0.5, M['truss'], 4)
            link(box(f'{prefix}G', (r * 2.6, r * 2.6, r * 3.2), at(i, t1)), M['truss'])
    if climb:
        ladder((x, y - w * 0.18, z), (x, y - w * 0.18, z + h), (0, -1, 0), 0.014, cage=False)


# ── ground ────────────────────────────────────────────────────────────────

def slab(prefix, sx, sy, h=0.02):
    """Sintered-regolith pad cast in bays, with a kerb line and bolted corners."""
    nx, ny = max(1, round(sx / 0.24)), max(1, round(sy / 0.24))
    blk(prefix + 'Base', sx - 0.004, sy - 0.004, h * 0.7, m=M['slab'])
    for i in range(nx):
        for j in range(ny):
            blk(prefix, sx / nx - 0.005, sy / ny - 0.005, h * (0.985 + 0.03 * R.random()), x=-sx / 2 + sx * (i + 0.5) / nx, y=-sy / 2 + sy * (j + 0.5) / ny, m=M['slab'], bevel=0.003)


def rocks(n, r0, r1, size=0.018, m=None, squash=(1, 1)):
    """Loose stones and clods scattered in a ring."""
    for _ in range(n):
        a, d = R.random() * math.tau, r0 + (r1 - r0) * R.random()
        s = size * (0.35 + 0.9 * R.random() ** 2)
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=1, radius=s)
        for v in bm.verts:
            v.co *= 0.75 + 0.45 * R.random()
            v.co.z *= 0.7
        o = mesh_obj('Rock', bm)
        x, y = d * math.cos(a) * squash[0], d * math.sin(a) * squash[1]
        o.location = (max(-0.49, min(0.49, x)), max(-0.49, min(0.49, y)), s * 0.25)
        o.rotation_euler = (R.random(), R.random(), R.random() * 6)
        link(o, m or M['regolith'], smooth_angle=25)


def mound(name, sx, sy, h, x=0, y=0, m=None, rough=0.10, seg=34, rings=9, flat=0.0, power=1.0):
    """Heaped soil: an uneven mound that thins out to nothing at its rim."""
    ph = [R.random() * 6.28 for _ in range(6)]
    bump = lambda a, t: 1 + rough * (math.sin(3 * a + ph[0]) + 0.6 * math.sin(7 * a + ph[1] + t * 5) + 0.45 * math.sin(13 * a + ph[2] + t * 11) + 0.5 * math.sin(t * 17 + ph[3] + a * 2)) / 2
    bm = bmesh.new()
    rows = []
    for k in range(rings + 1):
        t = k / rings
        row = []
        for i in range(seg):
            a = i / seg * math.tau
            q = (1 - t) * bump(a, t)
            z = h * min(1.0, max(0.0, math.sin(min(1, t / (1 - flat)) * math.pi / 2)) ** power) * (1 + (bump(a * 2 + 1, t * 1.7) - 1) * 0.8 * (t > 0))
            row.append(bm.verts.new((x + sx / 2 * q * math.cos(a), y + sy / 2 * q * math.sin(a), z if k else 0.0)) if k < rings else None)
        rows.append(row)
    top = bm.verts.new((x, y, h))
    for k in range(rings - 1):
        for i in range(seg):
            j = (i + 1) % seg
            bm.faces.new((rows[k][i], rows[k][j], rows[k + 1][j], rows[k + 1][i]))
    for i in range(seg):
        bm.faces.new((rows[rings - 1][i], rows[rings - 1][(i + 1) % seg], top))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return link(mesh_obj(name, bm), m or M['regolith'], smooth_angle=80)


def berm_ring(name, r_in, r_out, h, m=None, seg=40, rough=0.12, gap=None):
    """Uneven bank of soil around something round; `gap` = (angle, half width) leaves a way in."""
    ph = [R.random() * 6.28 for _ in range(4)]
    prof = [(r_in, 0.0), (r_in, 0.85), (r_in + (r_out - r_in) * 0.22, 1.0), (r_in + (r_out - r_in) * 0.5, 0.62), (r_in + (r_out - r_in) * 0.78, 0.22), (r_out, 0.0)]
    bm = bmesh.new()
    rows = []
    for i in range(seg):
        a = i / seg * math.tau
        w = 1 + rough * (math.sin(5 * a + ph[0]) + 0.7 * math.sin(11 * a + ph[1]) + 0.5 * math.sin(19 * a + ph[2]))
        if gap:
            d = abs((a - gap[0] + math.pi) % math.tau - math.pi)
            w *= min(1, max(0.02, (d - gap[1]) / 0.25))
        rows.append([bm.verts.new((q * math.cos(a), q * math.sin(a), h * z * w)) for q, z in prof])
    for i in range(seg):
        for k in range(len(prof) - 1):
            bm.faces.new((rows[i][k], rows[(i + 1) % seg][k], rows[(i + 1) % seg][k + 1], rows[i][k + 1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return link(mesh_obj(name, bm), m or M['regolith'], smooth_angle=70)


def bag(x, y, z, a, m=None, s=1.0):
    """One filled sandbag lying along direction a."""
    o = sphere('Bag', 0.5, (x, y, z), 7, 4)
    for v in o.data.vertices:
        c = v.co
        for k in range(3):
            c[k] = math.copysign(abs(c[k] * 2) ** 0.6 / 2, c[k])
    o.scale = (0.084 * s, 0.044 * s, 0.031 * s)
    o.rotation_euler = (0, 0, a + (R.random() - 0.5) * 0.16)
    link(o, m or M['bags'], smooth_angle=80)


def bag_ring(r, courses=3, gap=None, z=0.02, m=None):
    """Sandbag wall in staggered courses round a circle."""
    for c in range(courses):
        q = r - c * 0.004
        n = int(math.tau * q / 0.079)
        for i in range(n):
            a = (i + 0.5 * (c % 2)) / n * math.tau
            if gap and abs((a - gap[0] + math.pi) % math.tau - math.pi) < gap[1]:
                continue
            bag(q * math.cos(a), q * math.sin(a), z + 0.014 + c * 0.026, a + math.pi / 2, m)
