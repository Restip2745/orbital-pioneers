"""
Orbital Dawn: the colony ark (hull, spinning habitat ring, module kit), built from code.

Run headless (from the repo root):

    "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --factory-startup --python tools/blender/ark.py

Outputs:
    src/models/ark.glb.gz     root meshes:
                                ArkHull    spine truss, command section, tanks, reactor, radiators, engine
                                ArkRing    habitat ring + spokes + hub, centred at the origin (the game spins it about Z)
                                Mod_<id>   one per ark module, centred at the origin
                                ArkLeg, ArkFoot, ArkGantry, ArkAirlock   for the landed ark (ship units, Y up)
    docs/models/ark_*.png     preview renders

Contract (same as buildShip() / moduleMesh() in src/render/models.ts):
    ArkHull: nose toward +Z, "up" +Y, about 1 unit long. The ring sits at z = 0.33.
    Mod_<id>: long axis along Z, length = slots * 0.1 - 0.012, the outward face toward +X
              (the game puts modules 0.075 from the spine and turns them to face out).

This file thinks in three.js coordinates: T() converts a three.js point to
Blender's (Blender is Z-up, three.js Y-up; the glTF exporter undoes it).
"""

import math
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from common import *  # noqa: E402,F403
import kit  # noqa: E402
from livery import cover, paint, stencil  # noqa: E402
from kit import (window, door, louvre, panel_box, rail, ladder, fan, flange, pipe, valve, vcyl, blk, post, lamp_box, beacon,  # noqa: E402
                 dish_antenna, lattice_tower, vtank, pump, hvac, crate, on)

M = {}
CONFIG = dict(tile=0.075, ao=0.03, ground=False, dust=0.0, split=0.0, wire=0.0022)
ALONG_Z = (math.pi / 2, 0, 0)   # Blender rotation that lays a Z-axis primitive along three.js Z


def T(x, y, z):
    """three.js point -> Blender point."""
    return (x, -z, y)


def make_materials():
    paint(M)
    M['hull'] = M['white']
    M['hullDark'] = M['dark']
    M['truss'] = mat('Truss', srgb(0xa9acae), metal=0.4, rough=0.5)
    M['engine'] = mat('Engine', srgb(0x8d8780), metal=0.9, rough=0.42)
    M['panel'] = mat('Solar', srgb(0x1b2a52), metal=0.5, rough=0.3)
    M['window'] = mat('Window', srgb(0x0d1a22), rough=0.1, emit=srgb(0x9fe8ff), emit_strength=3.0)
    M['warm'] = mat('WarmLight', srgb(0x302010), rough=0.4, emit=srgb(0xffc070), emit_strength=3.0)
    M['green'] = mat('FarmGlow', srgb(0x0c2a12), rough=0.2, emit=srgb(0x6ff08a), emit_strength=2.5)
    M['red'] = mat('NavRed', srgb(0x300808), rough=0.4, emit=srgb(0xff3030), emit_strength=5.0)
    M['navGreen'] = mat('NavGreen', srgb(0x083010), rough=0.4, emit=srgb(0x30ff60), emit_strength=5.0)
    M['reactor'] = mat('ReactorGlow', srgb(0x102030), rough=0.3, emit=srgb(0x66ccff), emit_strength=4.0)
    M['pipe'] = mat('Pipe', srgb(0xb7a27a), metal=0.8, rough=0.4)
    M['aerogel'] = mat('Aerogel', srgb(0xe9e4d6), rough=0.8)
    # The base kit's fittings (doors, windows, rails...) in the ship's colours.
    kit.M.update({k: M[k] for k in ('grey', 'white', 'dark', 'seam', 'truss', 'steel', 'orange', 'yellow', 'blue', 'red2', 'foil', 'quilt')}, grating=M['dark'],
                 warm=M['warm'], cool=M['window'], red=M['red'], warmGlass=M['warm'], slab=M['hullDark'])


# ── three.js-frame helpers ────────────────────────────────────────────────

def tcyl(name, r, length, loc, sides=16, r2=None):
    """Cylinder along three.js Z, r at the -Z end, r2 at the +Z end."""
    o = cyl(name, r, length, sides, loc=T(*loc), rot=ALONG_Z, r2=r2)
    return o


def tlathe(name, profile, sides, loc=(0, 0, 0), **kw):
    """Revolve (radius, z) around three.js Z."""
    o = lathe(name, profile, sides, **kw)
    o.rotation_euler = ALONG_Z
    o.location = T(*loc)
    return o


def tbox(name, size, loc, spin=0.0):
    """Box sized (x, y, z) in three.js axes, turned by `spin` about three.js Z."""
    o = box(name, (size[0], size[2], size[1]), T(*loc))
    o.rotation_euler = (0, -spin, 0)
    return o


def tstrut(name, a, b, r, sides=6):
    return strut(name, T(*a), T(*b), r, sides)


def polar(r, a, z):
    return (r * math.cos(a), r * math.sin(a), z)


def fit(p, out, s=0.1, up=(0, 0, 1)):
    """Kit fittings (made facing Blender -Y at the origin) mounted on the skin at three.js point p, at scale s."""
    return placed(matrix=facing(T(*p), T(*out), T(*up)) @ Matrix.Scale(s, 4))


F0, FY = (0, 0, 0), (0, -1, 0)


def tring(name, r, z, w, t=0.0012, sides=24, m=None, loc=(0, 0, 0)):
    """Hoop round a body along three.js Z."""
    return link(tlathe(name, [(r, z - w / 2), (r + t, z - w / 2), (r + t, z + w / 2), (r, z + w / 2)], sides, loc=loc, cap_top=False, cap_bottom=False), m or M['seam'])


def plates(prefix, r, z0, z1, n, rows=1, m=None, gap=0.0016, t=0.0014, skip=(), phase=0.0, sub=3):
    """Whipple shield: curved armour plates standing a little off a round hull."""
    rnd = random.Random(zlib_crc(prefix))
    for k in range(rows):
        a0z = z0 + (z1 - z0) * k / rows + gap / 2
        a1z = z0 + (z1 - z0) * (k + 1) / rows - gap / 2
        for i in range(n):
            if (k, i) in skip:
                continue
            g = gap / 2 / r
            a0, a1 = phase + i / n * math.tau + g, phase + (i + 1) / n * math.tau - g
            q = r + t * (0.8 + 0.5 * rnd.random())
            bm = bmesh.new()
            rows_ = []
            # Two more rows near the ends, so the shade baked at the hoops stays by the hoops.
            levels = [a0z + (a1z - a0z) * q for q in (0, 0.2, 0.8, 1)]
            for z in levels:
                rows_.append([bm.verts.new(T(q * math.cos(a0 + (a1 - a0) * j / sub), q * math.sin(a0 + (a1 - a0) * j / sub), z)) for j in range(sub + 1)])
            lows = []
            for z in (a0z, a1z):
                lows.append([bm.verts.new(T((q - t) * math.cos(a0 + (a1 - a0) * j / sub), (q - t) * math.sin(a0 + (a1 - a0) * j / sub), z)) for j in range(sub + 1)])
            for j in range(sub):
                for p, q in zip(rows_, rows_[1:]):
                    bm.faces.new((p[j], p[j + 1], q[j + 1], q[j]))
                bm.faces.new((rows_[0][j], lows[0][j], lows[0][j + 1], rows_[0][j + 1]))
                bm.faces.new((rows_[-1][j], rows_[-1][j + 1], lows[1][j + 1], lows[1][j]))
            bm.faces.new([r[0] for r in rows_] + [lows[1][0], lows[0][0]])
            bm.faces.new([rows_[0][-1], lows[0][-1], lows[1][-1]] + [r[-1] for r in rows_[:0:-1]])
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            link(mesh_obj(f'{prefix}{k}_{i}', bm), m or M['hull'], smooth_angle=30)


def side_covers(sx, sy, L, n, sides=('+y', '-y', '-x'), x=0.0, m=None):
    """Smooth covers on the sides of a box module (three.js section sx × sy, length L along Z), n along it."""
    a, b = sx / 2, sy / 2
    ends = {'+x': ((a, -b), (a, b)), '-x': ((-a, b), (-a, -b)), '+y': ((a, b), (-a, b)), '-y': ((-a, -b), (a, -b))}
    for k in range(n):
        z0, z1 = -L / 2 + L * k / n, -L / 2 + L * (k + 1) / n
        for q in sides:
            (px, py), (qx, qy) = ends[q]
            cover(T(px + x, py, z0), T(qx + x, qy, z0), T(qx + x, qy, z1), T(px + x, py, z1), m, t=0.0022, edge=0.0014, gap=0.0012)


def lettering(text, p, out, h, up=(0, 0, 1), m=None, bend=0.0):
    """A stencil on the skin at three.js point p."""
    with placed(matrix=facing(T(*p), T(*out), T(*up))):
        stencil(text, h, m, at=(0, -0.0003, 0), bend=bend)


def zlib_crc(s):
    import zlib
    return zlib.crc32(s.encode())


def rcs(p, out, s=1.0):
    """Attitude-control quad: a pod with four nozzles."""
    with fit(p, out, s):
        link(box('RcsPod', (0.016, 0.010, 0.016), (0, -0.004, 0)), M['hull'], bevel=0.002)
        for d in ((1, 0, 0), (-1, 0, 0), (0, 0, 1), (0, 0, -1)):
            n = cyl('RcsN', 0.0018, 0.007, 8, r2=0.0036)
            n.matrix_basis = Matrix.Translation(Vector((0, -0.006, 0)) + Vector(d) * 0.010) @ Vector(d).to_track_quat('Z', 'Y').to_matrix().to_4x4()
            link(n, M['engine'])


def handrail(a, b, out, h=0.0035, n=2):
    """EVA handrail along the skin (three.js points)."""
    a, b, o = Vector(a), Vector(b), Vector(out).normalized() * h
    link(tstrut('HRail', a + o, b + o, 0.0006, 4), M['yellow'])
    for k in range(n + 1):
        p = a.lerp(b, k / n)
        link(tstrut('HPost', p, p + o, 0.0006, 4), M['yellow'])


# ── Hull ──────────────────────────────────────────────────────────────────

def build_hull():
    start = len(PARTS)
    rnd = random.Random(5)
    # Spine: square lattice truss round a service core with its cable and coolant runs.
    z0, z1, h = -0.43, 0.44, 0.032
    link(tcyl('Core', 0.016, z1 - z0, (0, 0, (z0 + z1) / 2), 12), M['hullDark'])
    corners = [(h, h), (-h, h), (-h, -h), (h, -h)]
    for i, (x, y) in enumerate(corners):
        link(tstrut(f'Longeron{i}', (x, y, z0), (x, y, z1), 0.0045), M['truss'])
        link(tstrut(f'Conduit{i}', (x * 0.62, y * 0.62, z0 + 0.02), (x * 0.62, y * 0.62, z1), 0.0034, 6), (M['pipe'], M['blue'], M['aerogel'], M['steel'])[i])
    bays = 17
    for k in range(bays + 1):
        z = z0 + (z1 - z0) * k / bays
        for i in range(4):
            (xa, ya), (xb, yb) = corners[i], corners[(i + 1) % 4]
            link(tstrut(f'Frame{k}{i}', (xa, ya, z), (xb, yb, z), 0.0026, 4), M['truss'])
            link(tbox(f'Node{k}{i}', (0.0125, 0.0125, 0.011), (xa, ya, z)), M['truss'], bevel=0.0015)
            if k < bays:
                zn = z0 + (z1 - z0) * (k + 1) / bays
                link(tstrut(f'Diag{k}{i}', (xa, ya, z), (xb, yb, zn), 0.0018, 4), M['truss'])
                link(tstrut(f'Diax{k}{i}', (xb, yb, z), (xa, ya, zn), 0.0018, 4), M['truss'])
        if k < bays and k % 2:
            # Replaceable equipment boxes hung in the bays.
            i = k // 2 % 4
            a = i * math.pi / 2
            link(tbox(f'Oru{k}', (0.012, 0.030, 0.034), polar(0.029, a, z + 0.026), a), (M['hull'], M['foil'], M['hullDark'])[k // 2 % 3], bevel=0.002)
            link(tbox(f'OruLid{k}', (0.002, 0.020, 0.022), polar(0.0355, a, z + 0.026), a), M['white'])

    # Command section at the nose: armoured pressurised drum, two window rows, docking port.
    link(tlathe('Command', [(0.045, 0.40), (0.066, 0.42), (0.070, 0.49), (0.0686, 0.493), (0.0672, 0.496), (0.0585, 0.5146), (0.056, 0.52), (0.036, 0.545), (0.0, 0.545)], 36, cap_bottom=False), M['hull'], bevel=0.002)
    plates('CmdA', 0.0675, 0.422, 0.448, 8, 1, sub=5)
    plates('CmdB', 0.0695, 0.473, 0.489, 8, 1, sub=5, m=M['orange'])
    link(tlathe('NoseBand', [(0.0590, 0.5145), (0.0565, 0.5200)], 36, cap_bottom=False, cap_top=False), M['hullDark'])
    link(tlathe('CommandBand', [(0.0708, 0.450), (0.0708, 0.471)], 36, cap_bottom=False, cap_top=False), M['seam'])
    for z in (0.4215, 0.449, 0.472, 0.4905):
        tring('CmdHoop', 0.0705, z, 0.003, 0.0018, 36, M['hullDark'])
    for i in range(18):
        a = (i + 0.5) / 18 * math.tau
        with fit(polar(0.0712, a, 0.4605), (math.cos(a), math.sin(a), 0), 0.24):
            window(F0, FY, 0.068, 0.036, M['window'] if i % 4 else M['warm'])
    for i in range(8):
        a = (i + 0.5) / 8 * math.tau
        c = Vector(polar(0.0632, a, 0.505))
        with fit(c, (math.cos(a), math.sin(a), 0.5), 0.22):
            window(F0, FY, 0.06, 0.03)
    for i in range(6):
        a = i / 6 * math.tau
        handrail(polar(0.0585, a, 0.518), polar(0.040, a, 0.541), (math.cos(a), math.sin(a), 0.9))
    link(tlathe('DockPort', [(0.032, 0.543), (0.032, 0.565), (0.024, 0.565), (0.024, 0.548), (0.0, 0.548)], 28, cap_bottom=False, cap_top=False), M['hullDark'], bevel=0.0012)
    tring('DockRing', 0.0322, 0.560, 0.004, 0.002, 28, M['steel'])
    for i in range(3):
        a = i / 3 * math.tau + 0.3
        link(tbox(f'DockPetal{i}', (0.0025, 0.013, 0.012), polar(0.0245, a, 0.570), a), M['steel'], bevel=0.001)
    for i in range(12):
        a = i / 12 * math.tau
        link(tbox(f'DockLatch{i}', (0.003, 0.004, 0.005), polar(0.0345, a, 0.553), a), M['orange' if i % 3 == 0 else 'hull'])
    link(tcyl('DockHatch', 0.017, 0.003, (0, 0, 0.5495), 20), M['white'], bevel=0.0008)
    for i in range(4):
        a = i / 4 * math.tau + 0.4
        link(tbox(f'DockLight{i}', (0.005, 0.005, 0.004), polar(0.041, a, 0.5455), a), M['warm'])
    for a in (0.0, math.pi):
        lettering('DAWN', polar(0.0697, a, 0.4345), (math.cos(a), math.sin(a), 0), 0.013, bend=0.0697)
    # Attitude quads, side hatches and antennas on the command drum.
    for i in range(4):
        a = i / 4 * math.tau + math.pi / 4
        rcs(polar(0.0715, a, 0.4345), (math.cos(a), math.sin(a), 0), 1.0)
    for a in (math.pi / 2, -math.pi / 2):
        with fit(polar(0.0692, a, 0.4235), (math.cos(a), math.sin(a), 0), 0.30):
            door(F0, FY, 0.05, 0.066, steps=0)
    # Backup solar wings: framed blankets on a tensioned boom.
    for side in (-1, 1):
        x0, x1 = side * 0.108, side * 0.272
        link(tstrut(f'WingBoom{side}', (side * 0.066, 0, 0.43), (x1, 0, 0.43), 0.0028), M['truss'])
        link(tcyl(f'WingDrive{side}', 0.007, 0.016, (side * 0.084, 0, 0.43), 12), M['hullDark'])
        for s in (-1, 1):
            for k in range(5):
                xa = x0 + (x1 - x0) * k / 5
                xb = x0 + (x1 - x0) * (k + 1) / 5
                link(tbox(f'Wing{side}{s}{k}', (abs(xb - xa) - 0.002, 0.0016, 0.034), ((xa + xb) / 2, 0, 0.43 + s * 0.0205)), M['panel'])
            for z in (0.0025, 0.0385):
                link(tbox(f'WingEdge{side}{s}{z}', (abs(x1 - x0) + 0.002, 0.0028, 0.0018), ((x0 + x1) / 2, 0, 0.43 + s * z)), M['hull'])
        for k in range(6):
            link(tbox(f'WingRib{side}{k}', (0.0018, 0.003, 0.078), (x0 + (x1 - x0) * k / 5, 0, 0.43)), M['hull'])
        for s in (-1, 1):
            link(tstrut(f'WingStay{side}{s}', (side * 0.084, 0, 0.43), (x0, 0, 0.43 + s * 0.038), 0.0016, 4), M['truss'])
    # High-gain dish on its mast, omni whips, a sensor turret.
    link(tstrut('DishMast', (0, 0.066, 0.485), (0, 0.105, 0.497), 0.003), M['truss'])
    with placed(matrix=Matrix.Translation(T(0, 0.108, 0.498))):
        dish_antenna((0, 0, 0), 0.028, 0.5, 0.0)
    for x, l in ((0.02, 0.05), (-0.024, 0.036)):
        link(tstrut('Whip', (x, -0.062, 0.495), (x, -0.062 - l, 0.505), 0.0009, 4), M['steel'])
    link(sphere('Turret', 0.009, T(0.0, -0.068, 0.478), 14, 8), M['hullDark'])
    link(cyl('TurretEye', 0.004, 0.006, 10, loc=T(0.0, -0.0755, 0.482)), M['window'])

    # Habitat ring bearing (the ring itself is ArkRing and spins).
    link(tcyl('Bearing', 0.050, 0.05, (0, 0, 0.33), 32), M['hullDark'], bevel=0.002)
    for z in (0.30, 0.36):
        link(tcyl('BearingCollar', 0.056, 0.012, (0, 0, z), 32), M['hull'], bevel=0.0015)
        for i in range(16):
            a = i / 16 * math.tau
            link(tbox('BearingLug', (0.004, 0.006, 0.009), polar(0.057, a, z), a), M['steel'])
    for z in (0.282, 0.378):
        link(tlathe('BearingCone', [(0.040, z - 0.012), (0.052, z)] if z < 0.33 else [(0.052, z - 0.012), (0.044, z)], 24), M['hullDark'])

    # Lander docking cradles (the game hangs up to three landers here): boom, crew tunnel, clamp jaws.
    for i in range(3):
        a = (i / 3) * math.tau + 0.5
        d = Vector((-math.sin(a), math.cos(a), 0))
        link(tstrut(f'Cradle{i}', polar(0.03, a, 0.09), polar(0.112, a, 0.09), 0.0046, 10), M['hull'])
        for s in (-1, 1):
            link(tstrut(f'CradleStay{i}{s}', Vector(polar(0.036, a, 0.09 + s * 0.035)), Vector(polar(0.105, a, 0.09 + s * 0.006)), 0.0021, 5), M['truss'])
        for q in (0.05, 0.07, 0.09):
            link(tstrut('CradleRib', Vector(polar(q - 0.001, a, 0.09)), Vector(polar(q + 0.001, a, 0.09)), 0.006, 10), M['hullDark'])
        link(tbox(f'CradleClamp{i}', (0.010, 0.026, 0.018), polar(0.114, a, 0.09), a), M['hullDark'], bevel=0.002)
        for s in (-1, 1):
            p = Vector(polar(0.121, a, 0.09)) + d * s * 0.012
            link(tbox(f'CradleJaw{i}{s}', (0.010, 0.004, 0.012), p, a), M['orange'], bevel=0.001)

    # Module mounting rails: the modules clip onto these (4 columns), with berthing pins and umbilicals.
    for c in range(4):
        a = c / 4 * math.tau + math.pi / 4
        d = Vector((-math.sin(a), math.cos(a), 0))
        for s in (-1, 1):
            p = Vector(polar(0.044, a, 0.06)) + d * s * 0.007
            link(tbox(f'Rail{c}{s}', (0.005, 0.004, 0.43), p, a), M['hull'])
        for k in range(9):
            z = -0.14 + k * 0.05
            link(tbox(f'RailTie{c}{k}', (0.008, 0.020, 0.006), polar(0.042, a, z), a), M['hullDark'])
            if k % 2:
                link(tcyl('Berth', 0.0045, 0.012, Vector(polar(0.046, a, z + 0.025)), 8), M['orange'])
        link(tstrut('RailLine', Vector(polar(0.041, a, -0.15)) + d * 0.013, Vector(polar(0.041, a, 0.27)) + d * 0.013, 0.0021, 5), M['pipe'])

    # Propellant: four insulated hydrogen tanks between the radiator planes.
    for i in range(4):
        a = i / 4 * math.tau + math.pi / 4
        x, y, _ = polar(0.088, a, 0)
        link(tlathe(f'Tank{i}', _capsule_profile(0.048, 0.19, 7), 28, loc=(x, y, -0.22)), M['quilt'])
        for zb in (-0.265, -0.22, -0.175):
            tring(f'TankBand{i}{zb}', 0.048, zb, 0.005, 0.0016, 28, M['hullDark'] if zb != -0.22 else M['orange'], loc=(x, y, 0))
        for z in (-0.3075, -0.1325):
            link(tcyl('TankBoss', 0.013, 0.010, (x, y, z), 14), M['steel'], bevel=0.001)
        d = Vector((math.cos(a), math.sin(a), 0))
        lettering('LH2', Vector((x, y, -0.198)) + d * 0.0486, d, 0.015, bend=0.0486)
        # A feed line down its inner side, valves.
        q0, q1 = polar(0.088, a, -0.314), polar(0.032, a, -0.335)
        sweep('Feed', [T(*q0), T(*polar(0.088, a, -0.328)), T(*polar(0.05, a, -0.335)), T(*q1)], 0.0042, M['aerogel'], 8)
        with placed(matrix=Matrix.Translation(T(*polar(0.066, a, -0.333)))):
            link(sphere('FeedValve', 0.0065, (0, 0, 0), 8, 5), M['steel'])
        for z in (-0.13, -0.31):
            for s in (-1, 1):
                d = Vector((-math.sin(a), math.cos(a), 0)) * s * 0.018
                link(tstrut('TankStrut', Vector(polar(0.040, a, z)), Vector(polar(0.072, a, z * 0.985)) + d, 0.0024, 5), M['truss'])

    # Radiators: long panels edge-on to the reactor, in the shield's shadow, fed by a manifold and heat pipes.
    for side in (-1, 1):
        for z in (-0.33, -0.26, -0.19):
            link(tstrut(f'RadBoom{side}{z}', (side * 0.03, 0, z), (side * 0.06, 0, z), 0.004), M['hullDark'])
        link(tcyl(f'Manifold{side}', 0.0062, 0.18, (side * 0.064, 0, -0.26), 12), M['steel'])
        for s in (-1, 1):
            link(tstrut(f'RadSpar{side}{s}', (side * 0.064, 0, -0.26 + s * 0.083), (side * 0.476, 0, -0.26 + s * 0.083), 0.0028, 6), M['truss'])
        for k in range(4):
            x = side * (0.075 + k * 0.1)
            for j in range(3):
                link(tbox(f'Radiator{side}{k}{j}', (0.092, 0.0026, 0.0525), (x + side * 0.048, 0, -0.26 + (j - 1) * 0.0538)), M['radiator'])
            link(tbox(f'RadJoint{side}{k}', (0.0045, 0.007, 0.168), (x, 0, -0.26)), M['hullDark'])
            for z in (-0.33, -0.26, -0.19):
                link(tcyl('RadHinge', 0.0048, 0.012, (x, 0, z), 8), M['steel'])
            for r in range(9):
                link(tbox(f'RadPipe{side}{k}{r}', (0.092, 0.0044, 0.0014), (x + side * 0.048, 0, -0.334 + r * 0.0185)), M['aerogel'])
        link(tbox(f'RadTip{side}', (0.004, 0.007, 0.168), (side * 0.476, 0, -0.26)), M['hullDark'])
        link(sphere(f'Nav{side}', 0.006, T(side * 0.482, 0, -0.26), 10, 6), M['navGreen'] if side > 0 else M['red'])

    # Reactor: layered shadow shield, gold vessel with control drums, glowing core, heat pipes.
    link(tlathe('Shield', [(0.012, -0.362), (0.071, -0.311), (0.075, -0.303), (0.075, -0.297), (0.0, -0.297)], 40), M['hullDark'], bevel=0.0015)
    for q, z in ((0.0575, -0.323), (0.0425, -0.336)):
        link(tlathe('ShieldStep', [(q, z), (q + 0.002, z), (q + 0.0035, z + 0.004)], 40, cap_top=False, cap_bottom=False), M['steel'])
    link(tcyl('Reactor', 0.026, 0.064, (0, 0, -0.39), 24), M['foil'], bevel=0.003)
    link(tcyl('ReactorCore', 0.0268, 0.008, (0, 0, -0.39), 24), M['reactor'])
    for z in (-0.418, -0.379, -0.401, -0.362):
        tring('ReactorHoop', 0.026, z, 0.003, 0.002, 24, M['steel'])
    for i in range(8):
        a = i / 8 * math.tau
        link(tcyl(f'Drum{i}', 0.0045, 0.020, polar(0.0275, a, -0.3675), 8), M['hullDark'])
        link(tstrut(f'HeatPipe{i}', polar(0.030, a, -0.417), polar(0.030, a, -0.350), 0.0014, 5), M['pipe'])
    link(tcyl('ReactorBoom', 0.01, 0.06, (0, 0, -0.335), 10), M['hullDark'])
    for i in range(4):
        a = i / 4 * math.tau
        link(tstrut(f'ReactorStrut{i}', polar(0.045, a, -0.330), polar(0.036, a, -0.424), 0.0024, 6), M['truss'])

    # Main engine: thrust frame, gimbal actuators, turbopumps with their plumbing, hooped bell.
    link(tlathe('ThrustFrame', [(0.03, -0.42), (0.046, -0.425), (0.046, -0.434), (0.0, -0.434)], 24), M['hullDark'], bevel=0.0015)
    for i in range(12):
        a = i / 12 * math.tau
        link(tbox('ThrustRib', (0.010, 0.003, 0.010), polar(0.043, a, -0.4215), a), M['steel'])
    for i in range(3):
        a = i / 3 * math.tau
        link(tcyl(f'Pump{i}', 0.0085, 0.024, polar(0.032, a, -0.446), 12), M['engine'], bevel=0.0012)
        link(tcyl(f'PumpBand{i}', 0.0094, 0.004, polar(0.032, a, -0.446), 12), M['hullDark'])
        sweep('PumpLine', [T(*polar(0.032, a, -0.456)), T(*polar(0.036, a + 0.25, -0.466)), T(*polar(0.0275, a + 0.55, -0.459))], 0.0026, M['pipe'], 6)
        b = a + math.pi / 3
        link(tstrut(f'Gimbal{i}', polar(0.040, b, -0.434), polar(0.041, b, -0.455), 0.0030, 8), M['white'])
        link(tstrut(f'GimbalRod{i}', polar(0.041, b, -0.455), polar(0.0385, b, -0.476), 0.0017, 6), M['steel'])
    prof = [(0.018, -0.436), (0.0165, -0.444), (0.022, -0.456), (0.0330, -0.471), (0.0440, -0.487), (0.0545, -0.503), (0.064, -0.519)]
    inner = [(r - 0.0022, z) for r, z in reversed(prof)]
    link(tlathe('Bell', prof + inner, 44, cap_top=False, cap_bottom=False), M['engine'], smooth_angle=50)
    for r, z in prof[2:6]:
        tring('BellHoop', r, z, 0.0024, 0.0022, 44, M['steel'])
    for i in range(22):
        a = i / 22 * math.tau
        for (r0, z_0), (r1, z_1) in zip(prof[2:], prof[3:]):
            link(tstrut('BellTube', polar(r0 + 0.0002, a, z_0), polar(r1 + 0.0002, a, z_1), 0.0011, 4), M['engine'])
    link(tcyl('Throat', 0.0145, 0.004, (0, 0, -0.447), 20), M['seam'])
    link(tlathe('BellLip', [(0.0675, -0.522), (0.0675, -0.516), (0.0620, -0.516), (0.0620, -0.522)], 44, cap_top=False, cap_bottom=False), M['hullDark'])
    # Hazard stripe at the reactor end of the spine.
    link(tlathe('Hazard', [(0.049, -0.292), (0.049, -0.284)], 4, cap_top=False, cap_bottom=False, phase=math.pi / 4), M['orange'])
    return join(PARTS[start:], 'ArkHull')


def _capsule_profile(r, length, n):
    """(radius, z) profile of a capsule centred at z = 0, total length `length`."""
    half = length / 2 - r
    pts = []
    for k in range(n + 1):
        t = -math.pi / 2 + math.pi / 2 * k / n
        pts.append((r * math.cos(t), -half + r * math.sin(t)))
    if half > r * 0.3:
        # Rings along the straight part, for the baked shading to vary over.
        pts += [(r, half * q) for q in (-0.75, -0.3, 0.3, 0.75)]
    for k in range(n + 1):
        t = math.pi / 2 * k / n
        pts.append((r * math.cos(t), half + r * math.sin(t)))
    pts[0] = (0.0, pts[0][1])
    pts[-1] = (0.0, pts[-1][1])
    return pts


# ── Habitat ring (spins) ──────────────────────────────────────────────────

def build_ring():
    start = len(PARTS)
    # Segmented torus: 24 pressure segments, their armour, joints and two rows of cabin windows.
    segs = 24
    R, r = 0.22, 0.026
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=segs * 2, minor_segments=14, location=(0, 0, 0))
    ring = bpy.context.active_object
    ring.rotation_euler = ALONG_Z
    # Smooth covers, every third segment a quilted blanket.
    bpy.context.view_layer.update()
    for quilted in (False, True):
        o = ring if quilted else ring.copy()
        if not quilted:
            o.data = ring.data.copy()
            bpy.context.collection.objects.link(o)
        bm = bmesh.new()
        bm.from_mesh(o.data)
        at = lambda f: int(math.atan2(f.calc_center_median().y, f.calc_center_median().x) / math.tau * segs + 0.5) % segs
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if (at(f) % 3 == 0) != quilted], context='FACES')
        bm.to_mesh(o.data)
        bm.free()
        link(o, M['quilt'] if quilted else M['white'], smooth_angle=50)
    for i in range(segs):
        a = (i + 0.5) / segs * math.tau
        # Joint collars between segments, their axis along the ring's tangent.
        tangent = Vector(T(-math.sin(a), math.cos(a), 0))
        for w, q, m in ((0.0050, 0.0016, M['hullDark']), (0.0022, 0.0026, M['orange' if i % 6 == 0 else 'grey'])):
            j = cyl(f'Joint{i}', r + q, w, 16)
            j.matrix_world = Matrix.Translation(T(R * math.cos(a), R * math.sin(a), 0)) @ tangent.to_track_quat('Z', 'Y').to_matrix().to_4x4()
            link(j, m)
        # Roof fittings on the fore and aft faces: tanks, vents, handrails.
        b = i / segs * math.tau
        for s in (-1, 1):
            p = polar(R, b, s * (r + 0.001))
            if i % 3 == 0:
                link(tbox('RingBox', (0.018, 0.016, 0.006), p, b), M['white'], bevel=0.0015)
                link(tbox('RingBoxLid', (0.012, 0.010, 0.0074), p, b), M['hullDark'])
            elif i % 3 == 1:
                t = Vector((-math.sin(b), math.cos(b), 0)) * 0.012
                handrail(Vector(p) - t, Vector(p) + t, (0, 0, s))
            else:
                link(tcyl('RingVent', 0.0055, 0.007, p, 10), M['steel'], bevel=0.001)
    # Outer face: a dark sill with framed windows, warm and cool cabins, and a running rail each side.
    for i in range(segs):
        for k in (-1, 0, 1):
            a = (i + k * 0.27) / segs * math.tau
            with fit(polar(R + r + 0.0002, a, 0), (math.cos(a), math.sin(a), 0), 0.20):
                window(F0, FY, 0.056, 0.042, M['warm'] if (i * 3 + k) % 4 == 0 else M['window'])
    # Inner face (the ceiling side): cable tray and coolant line all the way round.
    for q, z, w, m in ((R - r - 0.0002, 0.006, 0.004, M['pipe']), (R - r - 0.0002, -0.006, 0.004, M['blue'])):
        link(tlathe('RingLine', [(q, z - w / 2), (q - 0.003, z - w / 2), (q - 0.003, z + w / 2), (q, z + w / 2)], segs * 2, cap_top=False, cap_bottom=False), m)
    for i in range(4):
        a = (i / 4 + 1 / 24) * math.tau
        lettering(str(i + 1), polar(R, a, r + 0.0002), (0, 0, 1), 0.016, up=(math.cos(a), math.sin(a), 0))
    # Hub and spokes (spokes are elevator shafts: a tube in a light cage).
    link(tcyl('Hub', 0.058, 0.04, (0, 0, 0), 32), M['hull'], bevel=0.003)
    for z in (-0.013, 0.013):
        tring('HubHoop', 0.058, z, 0.004, 0.002, 32, M['hullDark'])
    for i in range(8):
        a = (i + 0.5) / 8 * math.tau
        for s in (-1, 1):
            link(tbox('HubHatch', (0.014, 0.012, 0.003), polar(0.045, a, s * 0.0205), a), M['white' if i % 2 else 'hullDark'], bevel=0.0008)
    for i in range(4):
        a = i / 4 * math.tau
        d = Vector((-math.sin(a), math.cos(a), 0))
        link(tstrut(f'Spoke{i}', polar(0.056, a, 0), polar(R - r + 0.003, a, 0), 0.0078, 12), M['hull'])
        for k in range(6):
            q = 0.068 + k * 0.0225
            link(tstrut('SpokeRib', polar(q - 0.0012, a, 0), polar(q + 0.0012, a, 0), 0.0092, 12), M['hullDark'])
        for s in (-1, 1):
            for z in (-1, 1):
                o = d * s * 0.0095 + Vector((0, 0, z * 0.0095))
                link(tstrut('SpokeCage', Vector(polar(0.058, a, 0)) + o, Vector(polar(R - r + 0.004, a, 0)) + o, 0.0014, 4), M['truss'])
        for q, m in ((0.0655, M['hullDark']), (R - r - 0.002, M['hullDark'])):
            link(tstrut('SpokeFoot', polar(q - 0.004, a, 0), polar(q + 0.004, a, 0), 0.0125, 12), m, bevel=0.001)
        link(tbox(f'SpokeCar{i}', (0.016, 0.022, 0.022), polar(0.125, a, 0), a), M['white'], bevel=0.003)
        link(tbox(f'SpokeCarWin{i}', (0.008, 0.0235, 0.007), polar(0.125, a, 0.003), a), M['warm'])
    for i in range(4):
        a = i / 4 * math.tau + math.pi / 4
        for s in (-1, 1):
            link(tstrut(f'Tie{i}{s}', polar(0.058, a, s * 0.014), polar(R - r + 0.003, a, s * 0.008), 0.0016, 4), M['truss'])
        link(tbox('TieLug', (0.006, 0.008, 0.024), polar(R - r + 0.001, a, 0), a), M['hullDark'])
    return join(PARTS[start:], 'ArkRing')


# ── Module kit ────────────────────────────────────────────────────────────
# Each module: long axis along three.js Z, centred, outward face toward +X.

SLOTS = {
    'stasis': 2, 'embryo': 1, 'farm': 1, 'printer': 1, 'assembly': 2, 'methalox': 1, 'hydrogen': 1,
    'reactorFuel': 1, 'cargo': 1, 'hangar': 2, 'medbay': 1, 'lab': 1, 'shield': 1, 'payload': 1,
}


def module_len(mid):
    return SLOTS[mid] * 0.1 - 0.012


def end_rings(prefix, r, L, sides=20, m=None):
    """Berthing collars with latches at both ends."""
    for s in (-1, 1):
        # Inset a little so its cap never shares a plane with the body's (no z-fighting).
        link(tcyl(f'{prefix}End{s}', r + 0.002, 0.005, (0, 0, s * (L / 2 - 0.004)), sides), m or M['hullDark'], bevel=0.0008)
        link(tcyl(f'{prefix}Port{s}', r * 0.45, 0.004, (0, 0, s * (L / 2 - 0.0005)), 14), M['steel'])
        for i in range(6):
            a = (i + 0.5) / 6 * math.tau
            link(tbox(f'{prefix}Latch', (0.003, 0.004, 0.008), polar(r + 0.0022, a, s * (L / 2 - 0.007)), a), M['steel'])


def drum(r, L, sides, m=None):
    """Plain round module body, with rows near the ends to keep the baked shade there."""
    e = L / 2
    return link(tlathe('Body', [(r - 0.002, -e), (r, -e + 0.002), (r, -e * 0.72), (r, 0), (r, e * 0.72), (r, e - 0.002), (r - 0.002, e)], sides), m or M['white'])


def outw(p, s=0.1, out=(1, 0, 0)):
    return fit(p, out, s)


def build_module(mid):
    start = len(PARTS)
    L = module_len(mid)
    if mid == 'stasis':
        # Hexagonal cryo-bay: rows of sleeper pods under glass, coolant headers, insulation belt.
        link(tcyl('Body', 0.036, L, (0, 0, 0), 6), M['white'], bevel=0.003)
        link(tcyl('Band', 0.0385, 0.018, (0, 0, 0), 6), M['foil'], bevel=0.001)
        for z in (-0.0115, 0.0115):
            link(tcyl('BandHoop', 0.0392, 0.003, (0, 0, z), 6), M['hullDark'])
        for f in (-1, 0, 1):
            a = f * math.pi / 3
            for k in range(8):
                z = -L / 2 + 0.018 + k * (L - 0.036) / 7
                if abs(z) < 0.016:
                    continue
                # Hexagon corners sit at multiples of 60 degrees; its flats are turned half a step.
                b = a + math.pi / 6 if f < 1 else -math.pi / 2
                with fit(polar(0.0312, b, z), (math.cos(b), math.sin(b), 0), 0.24, (-math.sin(b), math.cos(b), 0)):
                    window(F0, FY, 0.050, 0.082)
        for i in range(6):
            a = i / 6 * math.tau
            link(tstrut('Header', polar(0.0365, a, -L / 2 + 0.01), polar(0.0365, a, L / 2 - 0.01), 0.0018, 6), M['blue'] if i % 2 else M['aerogel'])
        end_rings('S', 0.036, L, 6)
    elif mid == 'embryo':
        # Cryogenic vault: vacuum-jacketed dewar with cooler heads and its own radiator fin.
        link(tlathe('Body', _capsule_profile(0.030, L, 5), 24), M['white'])
        for z in (-0.021, -0.007, 0.007, 0.021):
            tring('Rib', 0.030, z, 0.004, 0.002, 24, M['seam'])
        for i in range(3):
            a = -0.7 + i * 0.7
            for z in (-0.014, 0.014):
                with fit(polar(0.0302, a, z), (math.cos(a), math.sin(a), 0), 0.14):
                    link(cyl('Cooler', 0.04, 0.05, 12, loc=(0, -0.02, 0), rot=(math.pi / 2, 0, 0)), M['steel'], bevel=0.004)
                    link(cyl('CoolerCap', 0.026, 0.05, 12, loc=(0, -0.045, 0), rot=(math.pi / 2, 0, 0)), M['blue'])
        for s in (-1, 1):
            link(tbox('Fin', (0.024, 0.0018, L * 0.62), polar(0.0405, s * 1.25, 0), s * 1.25), M['radiator'])
            for k in range(4):
                link(tbox('FinPipe', (0.024, 0.003, 0.0014), polar(0.0405, s * 1.25, -0.021 + k * 0.014), s * 1.25), M['hullDark'])
        link(tbox('Lamp', (0.003, 0.008, 0.005), (0.0315, 0.0, 0.0)), M['window'])
        end_rings('E', 0.028, L)
    elif mid == 'farm':
        # Growth drum: ribbed glazing over lit racks, nutrient tanks on the back.
        link(tcyl('Body', 0.033, L, (0, 0, 0), 24), M['hull'], bevel=0.002)
        for k in range(4):
            z = -0.0285 + k * 0.019
            link(tcyl(f'Glass{k}', 0.0345, 0.0135, (0, 0, z), 24), M['green'])
            for s in (-1, 1):
                tring('GlassHoop', 0.0345, z + s * 0.0078, 0.0024, 0.0016, 24, M['hull'])
        for i in range(12):
            a = i / 12 * math.tau
            link(tbox('Mullion', (0.0024, 0.0018, 0.074), polar(0.0351, a, 0), a), M['hull'])
        for s in (-1, 1):
            a = math.pi + s * 0.5
            link(tlathe('Nutrient', _capsule_profile(0.0065, 0.05, 4), 10, loc=polar(0.040, a, 0)), M['blue'] if s > 0 else M['white'])
        end_rings('F', 0.033, L)
    elif mid == 'printer':
        # Foundry box: a glowing build chamber behind a window, feed hoppers, louvres and radiator strips.
        link(tbox('Body', (0.058, 0.050, L), (0, 0, 0)), M['hullDark'], bevel=0.004)
        side_covers(0.058, 0.050, L - 0.004, 2)
        link(tbox('Chamber', (0.004, 0.034, 0.024), (0.0285, 0, 0.022)), M['hull'], bevel=0.001)
        with outw((0.0308, 0, 0.022), 0.30):
            window(F0, FY, 0.075, 0.045, M['warm'])
        with outw((0.0292, 0, -0.018), 0.30):
            louvre(F0, FY, 0.12, 0.085, 6)
        for s in (-1, 1):
            link(tcyl('Hopper', 0.009, 0.026, (0.012, s * 0.030, 0.02), 14), M['orange'], bevel=0.0015)
            link(tlathe('HopperEnd', [(0.009, 0.007), (0.003, 0.0)], 14, loc=(0.012, s * 0.030, 0.0)), M['steel'])
            link(tstrut('Chute', (0.012, s * 0.030, 0.002), (0.012, s * 0.022, -0.012), 0.003, 8), M['steel'])
            link(tbox('Rad', (0.034, 0.002, 0.026), (0, s * 0.0262, -0.024)), M['radiator'])
        for y in (-0.019, 0.019):
            link(tbox('Lamp', (0.003, 0.004, 0.004), (0.0305, y, 0.0365)), M['window'])
    elif mid == 'assembly':
        # Assembly hall: big roller door, work lights, a folded manipulator on the outer face, tool lockers.
        link(tbox('Body', (0.062, 0.058, L), (0, 0, 0)), M['hullDark'], bevel=0.004)
        side_covers(0.062, 0.058, L - 0.004, 3)
        side_covers(0.062, 0.058, L - 0.004, 3, ('+x',))
        with outw((0.0334, -0.006, -0.052), 0.32):
            with placed((0, 0, -0.02)):
                kit.shutter(F0, FY, 0.10, 0.13, M['hull'], lit=True)
        link(tbox('Strip', (0.002, 0.005, L * 0.8), (0.0338, 0.0235, 0)), M['warm'])
        with outw((0.0334, 0.004, 0.066), 0.3):
            louvre(F0, FY, 0.09, 0.05, 5)
        link(cyl('ArmBase', 0.007, 0.010, 14, loc=T(0.035, -0.010, 0.012), rot=(0, math.pi / 2, 0)), M['hull'], bevel=0.001)
        pts = [(0.041, -0.010, 0.012), (0.050, -0.010, 0.040), (0.043, -0.010, 0.066), (0.050, -0.006, 0.076)]
        for a, b in zip(pts, pts[1:]):
            link(tstrut('Arm', a, b, 0.0028, 8), M['white'])
            link(sphere('ArmJ', 0.0045, T(*b), 10, 6), M['orange'])
        for s in (-1, 1):
            link(tstrut('Grip', pts[-1], (0.056, -0.006 + s * 0.004, 0.081), 0.0013, 5), M['steel'])
        for k in range(4):
            link(tbox('Locker', (0.034, 0.005, 0.026), (0, -0.0325, -0.057 + k * 0.038)), M['foil'] if k % 2 else M['grey'], bevel=0.0012)
            link(tbox('RoofBox', (0.026, 0.006, 0.020), (0, 0.0335, -0.057 + k * 0.038)), M['grey'] if k % 2 else M['hullDark'], bevel=0.0012)
    elif mid in ('methalox', 'hydrogen'):
        # Propellant: twin methane and oxygen spheres in a cradle, or one large foil-wrapped hydrogen dewar.
        if mid == 'methalox':
            for s, band in ((-1, M['orange']), (1, M['blue'])):
                link(tlathe(f'Tank{s}', _capsule_profile(0.032, 0.044 + 0.022, 6), 24, loc=(0, 0, s * 0.0205 * 0 + s * 0.011)), M['white'])
                tring('Girth', 0.0320, s * 0.0135, 0.006, 0.0016, 24, band)
            tring('Waist', 0.0320, 0, 0.004, 0.0030, 24, M['hullDark'])
            r = 0.032
        else:
            r = 0.034
            link(tlathe('Tank', _capsule_profile(r, L, 6), 28), M['foil'])
            for z in (-0.009, 0.009):
                tring('Girth', r, z, 0.004, 0.0016, 28, M['seam'])
        for i in range(4):
            a = i / 4 * math.tau + math.pi / 4
            link(tstrut('Cage', polar(r + 0.003, a, -L / 2 + 0.004), polar(r + 0.003, a, L / 2 - 0.004), 0.0018, 6), M['truss'])
        for s in (-1, 1):
            tring('CageRing', r - 0.004, s * (L / 2 - 0.005), 0.004, 0.0085, 24, M['hullDark'])
            link(tcyl('Boss', 0.010, 0.006, (0, 0, s * (L / 2 - 0.003)), 14), M['steel'])
        sweep('Line', [T(0.006, 0.0, L / 2 - 0.002), T(r + 0.0055, 0, L / 2 - 0.008), T(r + 0.0055, 0, -L / 2 + 0.012), T(0.012, 0, -L / 2 + 0.002)], 0.0022, M['aerogel'], 6, bend=0.008)
        with outw((r + 0.004, 0, 0), 0.22):
            valve((0, -0.012, 0), 0.010, (0, -1, 0))
            link(box('Gauge', (0.05, 0.02, 0.04), (0.05, -0.004, 0.05)), M['hullDark'])
            lamp_box('GaugeL', 0.05, -0.015, 0.05, M['window'], 0.012)
    elif mid == 'reactorFuel':
        # Fuel casks in an open shielded rack.
        link(tcyl('Core', 0.012, L, (0, 0, 0), 10), M['hullDark'])
        for k in range(5):
            a = k / 5 * math.tau
            link(tlathe(f'Cask{k}', _capsule_profile(0.0105, L * 0.86, 3), 14, loc=polar(0.0225, a, 0)), M['foil'])
            for z in (-0.022, 0.022):
                tring('CaskFin', 0.0105, z, 0.0025, 0.0014, 14, M['steel'], loc=polar(0.0225, a, 0))
            link(tcyl('CaskCap', 0.005, 0.006, polar(0.0225, a, L * 0.43 + 0.001), 8), M['red2'])
        for z in (-L / 2 + 0.004, -0.011, 0.011, L / 2 - 0.004):
            link(tcyl('Rack', 0.0355, 0.004, (0, 0, z), 20), M['hullDark'], bevel=0.0008)
        tring('Hazard', 0.0355, 0, 0.012, 0.0008, 20, M['orange'])
        tring('Hazard2', 0.0362, 0, 0.004, 0.0008, 20, M['yellow'])
    elif mid == 'cargo':
        # Four strapped containers in a frame.
        for i, (x, y) in enumerate(((1, 1), (1, -1), (-1, 1), (-1, -1))):
            m = (M['white'], M['orange'], M['blue'], M['white'])[i]
            link(tbox('Box', (0.026, 0.026, L * 0.94), (x * 0.0142, y * 0.0142, 0)), m, bevel=0.0012)
            link(tbox('Belt', (0.0272, 0.0272, 0.006), (x * 0.0142, y * 0.0142, 0.018)), M['hullDark'])
        for z in (-L / 2 + 0.003, 0, L / 2 - 0.003):
            for s in (-1, 1):
                link(tbox('FrameH', (0.063, 0.003, 0.005), (0, s * 0.0305, z)), M['hullDark'])
                link(tbox('FrameV', (0.003, 0.063, 0.005), (s * 0.0305, 0, z)), M['hullDark'])
        for x in (-1, 1):
            for y in (-1, 1):
                link(tbox('Corner', (0.004, 0.004, L), (x * 0.0305, y * 0.0305, 0)), M['steel'])
        link(tbox('Label', (0.0008, 0.012, 0.010), (0.0287, 0.0142, 0.0005)), M['white'])
    elif mid == 'hangar':
        # Lander hangar: clam-shell doors ajar over a lit bay, guide lights.
        link(tbox('Body', (0.062, 0.066, L), (-0.003, 0, 0)), M['hullDark'], bevel=0.003)
        side_covers(0.062, 0.066, L - 0.004, 3, x=-0.003)
        for s in (-1, 1):
            lettering('BAY', (-0.003, s * 0.0355, 0), (0, s, 0), 0.016, up=(1, 0, 0))
        link(tbox('Bay', (0.002, 0.016, L * 0.72), (0.0285, 0, 0)), M['warm'])
        for s in (-1, 1):
            leaf = tbox('Leaf', (0.004, 0.026, L * 0.76), (0.0325, s * 0.0215, 0), 0)
            leaf.rotation_euler = (0, s * 0.22, 0)
            link(leaf, M['hull'], bevel=0.001)
            for k in range(6):
                o = tbox('LeafRib', (0.0058, 0.025, 0.003), (0.0332, s * 0.0215, -L * 0.33 + k * L * 0.132))
                o.rotation_euler = (0, s * 0.22, 0)
                link(o, M['orange'] if k in (0, 5) else M['grey'])
            for z in (-L * 0.42, L * 0.42):
                link(tbox('Guide', (0.004, 0.005, 0.005), (0.0315, s * 0.025, z)), M['window'])
            link(tstrut('Hinge', (0.030, s * 0.0345, -L * 0.38), (0.030, s * 0.0345, L * 0.38), 0.0022, 6), M['steel'])
    elif mid == 'medbay':
        drum(0.032, L, 28)
        link(tbox('CrossBack', (0.0022, 0.024, 0.024), (0.0320, 0, 0)), M['hull'], bevel=0.001)
        link(tbox('CrossV', (0.002, 0.006, 0.019), (0.0335, 0, 0)), M['red'])
        link(tbox('CrossH', (0.002, 0.019, 0.006), (0.0335, 0, 0)), M['red'])
        for z in (-0.028, 0.028):
            tring('Band', 0.032, z, 0.004, 0.0018, 28, M['seam'])
        for s in (-1, 1):
            for z in (-0.013, 0.013):
                a = s * 0.85
                with fit(polar(0.0322, a, z), (math.cos(a), math.sin(a), 0), 0.24):
                    window(F0, FY, 0.06, 0.045, M['warm'] if z > 0 else M['window'])
            for k in range(3):
                link(tlathe('O2', _capsule_profile(0.0042, 0.03, 3), 8, loc=polar(0.0355, s * (1.6 + k * 0.28), 0)), M['blue'] if k == 1 else M['steel'])
        end_rings('M', 0.032, L)
    elif mid == 'lab':
        # Laboratory: observation blister, instrument boom, sample airlock, exposed experiment pallets.
        drum(0.030, L, 28)
        plates('LabP', 0.0300, -0.036, 0.036, 6, 2, skip=((0, 0), (0, 5), (1, 0), (1, 5)), sub=4)
        link(cyl('DomeBase', 0.0175, 0.006, 20, loc=T(0.0305, 0, 0.012), rot=(0, math.pi / 2, 0)), M['hullDark'], bevel=0.001)
        d = sphere('Dome', 0.0145, T(0.033, 0, 0.012), 16, 8)
        link(d, M['window'], smooth_angle=20)
        for i in range(4):
            a = i / 4 * math.pi
            c = lathe('DomeRib', [(0.0148, -0.0008), (0.0157, -0.0008), (0.0157, 0.0008), (0.0148, 0.0008)], 20, cap_top=False, cap_bottom=False)
            c.matrix_basis = Matrix.Translation(T(0.033, 0, 0.012)) @ Matrix.Rotation(a, 4, 'X')
            link(c, M['hull'])
        link(tstrut('Boom', (0.030, 0.008, -0.022), (0.058, 0.016, -0.030), 0.0018, 6), M['truss'])
        link(tstrut('BoomS', (0.030, 0.012, -0.010), (0.052, 0.015, -0.027), 0.0011, 5), M['truss'])
        link(tbox('Sensor', (0.009, 0.009, 0.013), (0.0605, 0.017, -0.031)), M['foil'], bevel=0.001)
        link(cyl('SensorEye', 0.0032, 0.004, 10, loc=T(0.066, 0.017, -0.031), rot=(0, math.pi / 2, 0)), M['window'])
        for s in (-1, 1):
            link(tbox('Pallet', (0.004, 0.018, 0.022), polar(0.0345, s * 1.5, -0.005), s * 1.5), M['foil' if s > 0 else 'panel'], bevel=0.0008)
        end_rings('L', 0.030, L)
    elif mid == 'shield':
        # Storm cellar: water-filled armour in stacked staves with hoops, one heavy hatch.
        link(tcyl('Body', 0.036, L, (0, 0, 0), 24), M['hullDark'], bevel=0.002)
        plates('Stave', 0.0368, -L / 2 + 0.004, L / 2 - 0.004, 8, 2, t=0.0030, gap=0.0020, sub=3)
        for z in (-L / 2 + 0.012, L / 2 - 0.012):
            tring('Hoop', 0.0404, z, 0.005, 0.0008, 24, M['orange'])
        with outw((0.0402, 0, 0), 0.30):
            link(cyl('Hatch', 0.036, 0.014, 18, loc=(0, 0, 0), rot=(math.pi / 2, 0, 0)), M['orange'], bevel=0.003)
            link(cyl('HatchRim', 0.043, 0.008, 18, loc=(0, 0.002, 0), rot=(math.pi / 2, 0, 0)), M['steel'], bevel=0.002)
            for k in range(4):
                post('Spoke', (0, -0.010, 0), (0.024 * math.cos(k * math.pi / 2), -0.010, 0.024 * math.sin(k * math.pi / 2)), 0.003, M['hullDark'], 5)
    else:  # payload: a stowed satellite in a cradle
        link(tbox('Bus', (0.036, 0.036, L * 0.58), (0, 0, 0)), M['foil'], bevel=0.002)
        for y in (-1, 1):
            link(tbox('BusRad', (0.026, 0.002, L * 0.45), (0, y * 0.0185, 0)), M['radiator'])
        for k in range(4):
            link(tbox('Panels', (0.0014, 0.034, L * 0.84), (0.0205 + k * 0.0022, 0, 0)), M['panel'] if k % 2 == 1 else M['hull'])
        for z in (-0.024, 0.024):
            link(tbox('PanelClamp', (0.012, 0.006, 0.005), (0.023, 0, z)), M['orange'])
        with placed(matrix=Matrix.Translation(T(0, 0, L * 0.30)) @ Matrix.Rotation(math.pi / 2, 4, 'X')):
            dish_antenna((0, 0, 0), 0.015, math.pi, 0.0)
        for s in (-1, 1):
            link(tbox(f'Cradle{s}', (0.052, 0.052, 0.004), (0, 0, s * (L / 2 - 0.002))), M['hullDark'], bevel=0.001)
            for y in (-1, 1):
                link(tstrut('CradleStrut', (-0.022, y * 0.022, s * (L / 2 - 0.003)), (-0.015, y * 0.015, s * 0.024), 0.0018, 5), M['truss'])
        for y in (-1, 1):
            link(tstrut('CradleRail', (-0.0245, y * 0.0245, -L / 2), (-0.0245, y * 0.0245, L / 2), 0.0020, 6), M['truss'])
    return join(PARTS[start:], f'Mod_{mid}')


# ── The landed ark's own hardware (standing frame: Blender Z is up) ───────

LEG_LEN = math.hypot(0.16, 0.13)


def ark_leg():
    # Folding landing leg, hinge at the origin, foot end at (0, 0, LEG_LEN); its outer side faces +X.
    start = len(PARTS)
    L = LEG_LEN
    link(cyl('Hinge', 0.011, 0.034, 16, rot=(math.pi / 2, 0, 0)), M['steel'], bevel=0.0015)
    for s in (-1, 1):
        link(box('Knuckle', (0.022, 0.005, 0.022), (0, s * 0.013, 0.003)), M['hullDark'], bevel=0.003)
        # Box girder: two tapering cheeks with lightening frames between them.
        for x0, x1 in ((-0.009, -0.0055), (0.009, 0.0055)):
            link(strut('Chord', (x0, s * 0.010, 0.006), (x1, s * 0.0055, L * 0.80), 0.0026, 8), M['hull'])
        for k in range(7):
            t0, t1 = k / 7, (k + 1) / 7
            w = lambda t: 0.009 + (0.0055 - 0.009) * t
            y = lambda t: 0.010 + (0.0055 - 0.010) * t
            z = lambda t: 0.006 + (L * 0.80 - 0.006) * t
            sg = 1 if k % 2 else -1
            link(strut('Lace', (sg * w(t0), s * y(t0), z(t0)), (-sg * w(t1), s * y(t1), z(t1)), 0.0014, 5), M['truss'])
    link(box('Fairing', (0.0035, 0.020, L * 0.62), (0.0105, 0, L * 0.36), (0, -0.018, 0)), M['hull'], bevel=0.0015)
    link(box('FairStripe', (0.0045, 0.0205, 0.010), (0.0095, 0, L * 0.55), (0, -0.018, 0)), M['orange'])
    # Shock absorber: polished piston out of a cylinder, hydraulic lines alongside.
    link(cyl('ShockCyl', 0.0082, L * 0.22, 16, loc=(0, 0, L * 0.72)), M['hullDark'], bevel=0.0015)
    link(cyl('ShockRing', 0.0095, 0.005, 16, loc=(0, 0, L * 0.83)), M['orange'], bevel=0.001)
    link(cyl('Piston', 0.0055, L * 0.20, 14, loc=(0, 0, L * 0.90)), M['steel'])
    link(sphere('Ball', 0.0085, (0, 0, L), 12, 8), M['steel'])
    link(box('StrutLug', (0.012, 0.016, 0.012), (-0.006, 0, L * 0.55)), M['steel'], bevel=0.002)
    for y in (-0.004, 0.004):
        link(strut('Hose', (-0.008, y, 0.01), (-0.007, y, L * 0.66), 0.0011, 5), M['pipe'])
    return join(PARTS[start:], 'ArkLeg')


def ark_foot():
    # Foot pad, its centre at the leg's end; stays level with the ground.
    start = len(PARTS)
    o = lathe('Pad', [(0.024, -0.004), (0.031, -0.0015), (0.032, 0.001), (0.027, 0.004), (0.010, 0.0062), (0.0, 0.0062)], 28)
    link(o, M['hullDark'], bevel=0.0006, smooth_angle=30)
    for k in range(8):
        a = k / 8 * math.tau
        link(box('Web', (0.018, 0.0018, 0.005), (0.018 * math.cos(a), 0.018 * math.sin(a), 0.0055), (0, 0.14, a)), M['steel'])
    link(cyl('Socket', 0.0115, 0.010, 16, loc=(0, 0, 0.007), r2=0.0095), M['steel'], bevel=0.0012)
    link(lathe('PadRim', [(0.0322, -0.001), (0.0322, 0.0012)], 28, cap_top=False, cap_bottom=False), M['orange'])
    return join(PARTS[start:], 'ArkFoot')


def ark_gantry():
    # Service tower. three.js +Z (Blender -Y) points away from the hull; the access arm reaches back 0.15.
    start = len(PARTS)
    H, w, R_ = 0.62, 0.034, 0.2
    orange, S = M['white'], 0.3
    c = [(-w / 2, -w / 2), (w / 2, -w / 2), (w / 2, w / 2), (-w / 2, w / 2)]
    levels = 14
    for i, (x, y) in enumerate(c):
        link(box('Post', (0.0036, 0.0036, H), (x, y, H / 2)), orange)
        link(box('Foot', (0.012, 0.012, 0.005), (x, y, 0.0025)), M['hullDark'], bevel=0.001)
        (xb, yb) = c[(i + 1) % 4]
        for k in range(levels):
            z0, z1 = H * k / levels, H * (k + 1) / levels
            link(strut('Hor', (x, y, z1), (xb, yb, z1), 0.0013, 4), orange)
            link(strut('BrA', (x, y, z0), (xb, yb, z1), 0.0009, 4), M['truss'])
            link(strut('BrB', (xb, yb, z0), (x, y, z1), 0.0009, 4), M['truss'])
    # Elevator rails, car, counterweight; landings with railings every few levels.
    for x in (-0.008, 0.008):
        link(strut('LiftRail', (x, 0.0, 0.0), (x, 0.0, H), 0.0011, 4), M['steel'])
    link(box('Car', (0.022, 0.020, 0.030), (0, 0, H * 0.38)), M['white'], bevel=0.002)
    for s in (-1, 1):
        link(box('CarWin', (0.014, 0.0212, 0.009), (0, 0, H * 0.38 + 0.005)), M['warm'])
    for k in (3, 6, 9, 12):
        z = H * k / levels
        with placed((0, 0, z), scale=S):
            blk('Landing', 0.19, 0.19, 0.006, m=M['hullDark'])
            rail([(-0.095, -0.095, 0.006), (0.095, -0.095, 0.006), (0.095, 0.095, 0.006), (-0.095, 0.095, 0.006)], 0.034, closed=True, r=0.0022)
            lamp_box('LandingLamp', 0.09, -0.09, 0.05, M['warm'], 0.012)
    # Stair flights zig-zag up the outer face.
    for k in range(levels):
        z0, z1 = H * k / levels, H * (k + 1) / levels
        s = 1 if k % 2 else -1
        for y in (-0.0205, -0.0255):
            link(strut('Stringer', (-s * 0.014, y, z0), (s * 0.014, y, z1), 0.0009, 4), M['hullDark'])
            link(strut('StairRail', (-s * 0.014, y, z0 + 0.010), (s * 0.014, y, z1 + 0.010), 0.0006, 4), M['yellow'])
        for j in range(8):
            t = (j + 0.5) / 8
            link(box('Tread', (0.0032, 0.0050, 0.0007), (s * 0.014 * (2 * t - 1), -0.023, z0 + (z1 - z0) * t)), M['hullDark'])
    # Cable and propellant risers.
    for x, m in ((-0.0205, M['blue']), (-0.0235, M['aerogel']), (0.0205, M['pipe']), (0.0235, M['steel'])):
        link(strut('Riser', (x, 0.004, 0.0), (x, 0.004, H - 0.02), 0.0016, 6), m)
    # Head house with windows all round, a small crane, beacon.
    link(box('Cab', (0.046, 0.046, 0.032), (0, 0, H + 0.016)), M['white'], bevel=0.003)
    link(box('CabRoof', (0.050, 0.050, 0.003), (0, 0, H + 0.0335)), M['hullDark'], bevel=0.001)
    for out in ((0, -1, 0), (1, 0, 0), (-1, 0, 0)):
        with placed(matrix=facing(Vector(out) * 0.0232 + Vector((0, 0, H + 0.019)), out) @ Matrix.Scale(0.32, 4)):
            for x in (-0.036, 0.036):
                with placed((x, 0, 0)):
                    window(F0, FY, 0.052, 0.036, M['warm'])
    with placed((0, 0, H + 0.035), scale=0.3):
        hvac(-0.03, 0.03, 0, 0.08, 0.07, 0.035)
    link(strut('CraneMast', (0.017, -0.017, H + 0.034), (0.017, -0.017, H + 0.052), 0.0022, 6), M['yellow'])
    link(strut('CraneJib', (0.012, -0.010, H + 0.052), (0.040, -0.052, H + 0.056), 0.0017, 5), M['yellow'])
    link(strut('CraneRope', (0.040, -0.052, H + 0.056), (0.040, -0.052, H - 0.03), 0.0005, 4), M['hullDark'])
    link(strut('BeaconMast', (0, 0, H + 0.034), (0, 0, H + 0.062), 0.0011, 4), M['steel'])
    link(sphere('Beacon', 0.0052, (0, 0, H + 0.064), 10, 6), M['red'])
    # Access arm into the hull: ribbed pressurised tunnel on a truss, with a bellows at the end; a lower umbilical arm.
    reach = R_ - 0.05
    z = H - 0.010
    link(box('Arm', (0.015, reach - 0.022, 0.016), (0, 0.022 + (reach - 0.022) / 2, z)), M['white'], bevel=0.002)
    for k in range(7):
        link(box('ArmRib', (0.0172, 0.0026, 0.0182), (0, 0.032 + k * 0.0165, z)), M['hull'], bevel=0.0006)
    for s in (-1, 1):
        for k in range(6):
            link(box('ArmWin', (0.0004, 0.007, 0.004), (s * 0.0077, 0.040 + k * 0.0165, z + 0.002)), M['warm'])
        link(strut('ArmStay', (s * 0.012, 0.017, H - 0.075), (s * 0.006, 0.095, z - 0.009), 0.0014, 5), M['orange'])
    for k in range(4):
        link(box('Bellows', (0.018 - 0.001 * (k % 2), 0.0022, 0.019 - 0.001 * (k % 2)), (0, reach - 0.008 + k * 0.0026, z)), M['hullDark'])
    link(strut('Umb', (0.010, 0.017, H * 0.44), (0.010, 0.095, H * 0.44), 0.0022, 6), orange)
    sweep('UmbHose', [(0.010, 0.017, H * 0.44 - 0.004), (0.010, 0.055, H * 0.44 - 0.020), (0.010, 0.095, H * 0.44 - 0.003)], 0.0018, M['aerogel'], 6, bend=0.03)
    # Elevator lobby at the foot.
    link(box('Lobby', (0.054, 0.050, 0.024), (0, -0.006, 0.012)), M['white'], bevel=0.002)
    link(box('LobbyRoof', (0.058, 0.054, 0.0025), (0, -0.006, 0.0252)), M['hullDark'], bevel=0.0008)
    with placed((0, -0.0312, 0.0008), scale=0.26):
        door((0, 0, 0), FY, 0.05, 0.068)
        for x in (-0.068, 0.068):
            window((x, 0, 0.048), FY, 0.045, 0.034, M['warm'])
    with placed((0.0, -0.045, 0), scale=0.24):
        crate(0.14, 0.02, 0, m=M['white'])
        crate(0.14, -0.05, 0, m=M['blue'], rz=0.2)
        crate(-0.15, 0.0, 0, rz=1.4)
        pump(-0.15, 0.10, 0, 1.57)
    return join(PARTS[start:], 'ArkGantry')


def ark_airlock():
    # Ground airlock: ribbed drum with a domed roof; its outer door faces three.js +X.
    start = len(PARTS)
    link(cyl('Base', 0.0225, 0.003, 24, loc=(0, 0, 0.0015)), M['hullDark'], bevel=0.0006)
    link(lathe('Shell', [(0.020, 0.002), (0.0185, 0.0215), (0.0160, 0.0268), (0.0100, 0.0305), (0.0004, 0.0318)], 24, cap_bottom=False), M['white'], smooth_angle=45)
    for q, z in ((0.0198, 0.0065), (0.0190, 0.0150), (0.0187, 0.0215)):
        link(lathe('Hoop', [(q, z - 0.0008), (q + 0.0012, z - 0.0008), (q + 0.0012, z + 0.0008), (q, z + 0.0008)], 24, cap_top=False, cap_bottom=False), M['hull'])
    link(cyl('Hatch', 0.0055, 0.0025, 14, loc=(0, 0, 0.0325)), M['steel'], bevel=0.0006)
    link(sphere('Beacon', 0.0016, (0, 0, 0.0350), 8, 5), M['red'])
    link(box('Porch', (0.010, 0.0165, 0.0175), (0.0190, 0, 0.0088)), M['hull'], bevel=0.0012)
    with placed(matrix=facing((0.0242, 0, 0.0008), (1, 0, 0)) @ Matrix.Scale(0.20, 4)):
        door(F0, FY, 0.05, 0.066)
    for a in (1.3, 2.4, -1.3, -2.4):
        d = (math.cos(a), math.sin(a), 0)
        with placed(matrix=facing((d[0] * 0.0197, d[1] * 0.0197, 0.0110), d) @ Matrix.Scale(0.20, 4)):
            window(F0, FY, 0.036, 0.026, M['warm'])
    for y in (-1, 1):
        link(cyl('Bottle', 0.0024, 0.012, 10, loc=(0.0190, y * 0.0115, 0.0065)), M['blue' if y > 0 else 'steel'], bevel=0.0006)
    return join(PARTS[start:], 'ArkAirlock')


# ── Preview: modules placed the way buildModules() does it ────────────────

def place_modules(ids, mods):
    ring = lambda r: 0.21 - r * 0.1
    items = sorted(ids, key=lambda i: -SLOTS[i])
    grid = [[False] * 4 for _ in range(4)]
    for mid in items:
        n = SLOTS[mid]
        spot = None
        for c in range(4):
            for r in range(0, 5 - n):
                if spot is None and not any(grid[c][r:r + n]):
                    spot = (c, r)
        if spot is None:
            continue
        c, r = spot
        for k in range(n):
            grid[c][r + k] = True
        z = (ring(r) + ring(r + n - 1)) / 2
        a = c / 4 * math.tau + math.pi / 4
        o = mods[mid].copy()
        bpy.context.collection.objects.link(o)
        o.matrix_world = Matrix.Translation(T(0.075 * math.cos(a), 0.075 * math.sin(a), z)) @ Matrix.Rotation(-a, 4, 'Y')


def main():
    reset()
    configure(**CONFIG)
    make_materials()
    hull = build_hull()
    ring = build_ring()
    mods = {mid: build_module(mid) for mid in SLOTS}
    configure(ground=True, ao=0.02)
    landed = [ark_leg(), ark_foot(), ark_gantry(), ark_airlock()]
    export_glb([hull, ring, *mods.values(), *landed], 'ark.glb')
    if not DO_RENDER:
        return
    for k, o in enumerate(landed):
        o.location = (6 + (0, 0.08, 0.3, 0.45)[k], 0, 0)
        o.rotation_euler = (0, 0, (0, 0, 0.6, -0.9)[k])
    # Park the kit away from the ark for the module sheet, then assemble an ark.
    # Sheet: two rows of seven, long axis across the frame, outer face to the camera.
    for i, (mid, o) in enumerate(mods.items()):
        o.location = (2 + (i % 7) * 0.24, 0, 0.32 - (i // 7) * 0.2)
        o.rotation_euler = (0, 0, -math.pi / 2)
    ring.location = T(0, 0, 0.33)
    place_modules(['stasis', 'stasis', 'embryo', 'farm', 'printer', 'assembly', 'methalox', 'hydrogen', 'cargo', 'hangar', 'medbay', 'lab'], mods)
    setup_render()
    ground = bpy.data.objects.get('Ground')
    if ground:
        bpy.data.objects.remove(ground)
    # Hero: three-quarter from the front, star low behind.
    camera((1.1, -1.25, 0.55), (0, -0.02, 0.0), lens=40)
    render('ark_hero')
    camera((-1.0, 0.7, 0.45), (0, 0.0, 0.0), lens=40)
    render('ark_rear')
    camera((2.72, -2.3, 0.75), (2.72, 0, 0.21), lens=50)
    render('ark_modules', res=(1800, 560))
    camera((6.55, -1.0, 0.45), (6.22, 0, 0.29), lens=45)
    render('ark_landed_kit', res=(1000, 1100))


if __name__ == '__main__':
    main()
