"""
Orbital Dawn: the facilities of the global ocean world (Nerin h), built from code.

Run headless (from the repo root), with Blender 5.3 or `pip install bpy==5.3.1`:

    python tools/blender/ocean.py -- --samples 48

Outputs:
    src/models/ocean.glb    root meshes:
                              O_raft, O_raftS  the deck every facility stands on, full size and small
                              O_arkpetal       an eighth of the deck a landed ark unfolds round itself
                              O_<def>          what stands on it: deck (open, waiting for its plant), subhab,
                                               otec, ironworks, magworks, algae, mine (drilling rig)
                              O_seapad         plain landing deck, its own shape
    docs/models/ocean_sheet.png preview render

Same style and materials as tools/blender/buildings.py: one unit is about 60 m,
footprint inside -0.5..0.5, front toward the viewer (Blender -Y, glTF +Z).
z = 0 is the top of the deck; the columns down into the sea are src/render/seaPlatform.ts.
"""

import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from common import *  # noqa: E402,F403
import buildings as B  # noqa: E402
from kit import *  # noqa: E402,F403
from kit import M  # noqa: E402
from buildings import name  # noqa: E402

DECK = 0.07  # depth of the deck box: DECK_BOX in seaPlatform.ts
SEA = -0.37  # still water, as SEA_DECK there


def make_materials():
    B.make_materials()
    M['deck1'] = mat('DeckPaint', srgb(0x66716f), metal=0.2, rough=0.7)
    M['deck2'] = mat('DeckPaint2', srgb(0x5d6866), metal=0.2, rough=0.7)
    M['float'] = mat('FloatOrange', srgb(0xd8862a), metal=0.2, rough=0.6)
    M['brine'] = mat('Brine', srgb(0x45677d), metal=0.2, rough=0.12)
    M['rust'] = mat('IronSludge', srgb(0x8c3d1e), metal=0.0, rough=0.35)
    M['algae'] = mat('AlgaeWater', srgb(0x3f8a2c), rough=0.15, emit=srgb(0x2f7a22), emit_strength=0.35)
    M['netting'] = mat('Netting', srgb(0x4a4e52), metal=0.2, rough=0.85)
    M['salt'] = mat('SaltCrust', srgb(0xd8cfc0), rough=0.95)


# ── the deck ──────────────────────────────────────────────────────────────

def raft(w, boats):
    """A deck box: plated top, girders showing in its sides, railings that stop where a bridge can land."""
    h = w / 2
    blk('Core', w - 0.03, w - 0.03, DECK - 0.008, z=-DECK, m=M['dark'])
    n = 4 if boats else 2
    for i in range(n):
        for j in range(n):
            s = (w - 0.02) / n
            blk('Plate', s - 0.004, s - 0.004, 0.008, -h + 0.01 + s * (i + 0.5), -h + 0.01 + s * (j + 0.5), -0.008, m=M['deck2'] if (i + j) % 2 else M['deck1'])
    for k in range(4):
        with placed((0, 0, 0), k * math.pi / 2):
            blk('TopChord', w, 0.016, 0.014, y=-h + 0.008, z=-0.015, m=M['white'], bevel=0.002)
            blk('LowChord', w, 0.016, 0.014, y=-h + 0.008, z=-DECK, m=M['white'], bevel=0.002)
            c = 8 if boats else 5
            for i in range(c + 1):
                x = -h + 0.012 + (w - 0.024) * i / c
                blk('Rib', 0.012, 0.012, DECK - 0.028, x, -h + 0.008, -DECK + 0.014, m=M['white'])
            blk('Lane', 0.36, 0.012, 0.002, y=-h + 0.03, m=M['yellow'])
            gap = 0.21
            for s in (-1, 1):
                rail([(s * gap, -h + 0.006, 0), (s * (h - 0.006), -h + 0.006, 0)], 0.03, r=0.0019)
                light('EdgeLamp', s * (h - 0.012), -h + 0.012, 0.042, M['cool'], 0.014)
    # Under the deck: pipe runs that show from a low camera.
    for x in (-0.12, 0.14):
        hcyl('Under', 0.012, w * 0.86, x=x * w, z=-DECK - 0.014, axis='Y', m=M['grey'], sides=8)
    if not boats:
        return
    # Ladder and boat landing down one column, a lifeboat on each side of the back edge.
    q = w * 0.37
    ladder((q, -q - 0.078, SEA + 0.09), (q, -q - 0.078, -DECK), (0, -1, 0))
    blk('Landing', 0.13, 0.07, 0.006, q, -q - 0.10, SEA + 0.09, m=M['grating'])
    rail([(q - 0.065, -q - 0.135, SEA + 0.096), (q + 0.065, -q - 0.135, SEA + 0.096)], 0.026)
    for s in (-1, 1):
        with placed((s * 0.36, h + 0.036, -0.012)):
            o = lathe('Boat', [(0.004, -0.06), (0.018, -0.048), (0.025, -0.02), (0.025, 0.025), (0.018, 0.048), (0.004, 0.06)], 14)
            o.rotation_euler = (0, math.pi / 2, 0)
            link(o, M['orange'], smooth_angle=50)
            blk('Cox', 0.026, 0.024, 0.014, x=-0.02, z=0.02, m=M['orange'], bevel=0.003)
            for x in (-0.034, 0.034):
                sweep('Davit', [(x, -0.045, 0.012), (x, -0.045, 0.066), (x, 0.0, 0.066)], 0.004, M['yellow'], 6)
                post('Fall', (x, 0, 0.066), (x, 0, 0.022), 0.0014, M['dark'], 3)


def o_raft():
    raft(1.04, True)


def o_raft_small():
    raft(0.6, False)


ARK_IN, ARK_OUT = 0.9, 1.9  # inner and outer reach of a petal: as in seaPlatform.ts


def o_arkpetal():
    # One eighth of the deck an ark unfolds round itself; it lies along +X and hinges at ARK_IN.
    k = math.tan(math.pi / 8)
    a, b = ARK_IN + 0.012, ARK_OUT
    bm = bmesh.new()
    q = [[bm.verts.new((x, s * (x * k - 0.01), z)) for x, s in ((a, -1), (b, -1), (b, 1), (a, 1))] for z in (-DECK + 0.006, -0.008)]
    bm.faces.new(q[1])
    bm.faces.new(list(reversed(q[0])))
    for i in range(4):
        bm.faces.new((q[0][i], q[0][(i + 1) % 4], q[1][(i + 1) % 4], q[1][i]))
    link(mesh_obj('Core', bm), M['dark'], smooth_angle=20)
    n = 4
    for i in range(n):
        x0, x1 = a + (b - a) * i / n, a + (b - a) * (i + 1) / n
        c = 2 + i // 2
        for j in range(c):
            y = lambda x, t: (x * k - 0.012) * (2 * t - 1)
            cover((x0, y(x0, j / c), -0.008), (x1, y(x1, j / c), -0.008), (x1, y(x1, (j + 1) / c), -0.008), (x0, y(x0, (j + 1) / c), -0.008),
                  M['deck2'] if (i + j) % 2 else M['deck1'], t=0.008, edge=0.002, gap=0.002)
    w = b * k
    for z in (-0.015, -DECK):
        blk('Chord', 0.016, 2 * w, 0.014, x=b - 0.008, z=z, m=M['white'], bevel=0.002)
    for i in range(11):
        blk('Rib', 0.012, 0.012, DECK - 0.028, b - 0.008, -w + 0.012 + (2 * w - 0.024) * i / 10, -DECK + 0.014, m=M['white'])
    for s in (-1, 1):
        rail([(b - 0.008, s * 0.23, 0), (b - 0.008, s * (w - 0.006), 0)], 0.03, r=0.0019)
        light('EdgeLamp', b - 0.014, s * (w - 0.02), 0.042, M['cool'], 0.016)
        hcyl('Hinge', 0.022, 0.16, x=a, y=s * 0.2, z=-0.03, axis='Y', sides=12, m=M['orange'])
    blk('Lane', 0.012, 0.44, 0.002, x=b - 0.04, z=0.0005, m=M['yellow'])
    blk('Walk', b - a - 0.08, 0.008, 0.002, x=(a + b) / 2, y=0.18, z=0.0005, m=M['white'])
    blk('Walk', b - a - 0.08, 0.008, 0.002, x=(a + b) / 2, y=-0.18, z=0.0005, m=M['white'])


def quarters(x, y, sx, sy, floors=2, rz=0.0):
    """Stacked cabins for the crew on watch."""
    with placed((x, y, 0), rz):
        for k in range(floors):
            hall(sx, sy, 0.075, z=0.004 + k * 0.08, c=0.012, eave=0.012, band=k == floors - 1)
            n = max(2, int(sx / 0.06))
            for i in range(n):
                window((-sx / 2 + sx * (i + 0.5) / n, -sy / 2 - 0.0005, 0.046 + k * 0.08), (0, -1, 0), 0.026, 0.018)
            blk('Gallery', sx + 0.03, 0.026, 0.004, y=-sy / 2 - 0.013, z=0.002 + k * 0.08, m=M['grating'])
            if k:
                rail([(-sx / 2 - 0.012, -sy / 2 - 0.025, 0.006 + k * 0.08), (sx / 2 + 0.012, -sy / 2 - 0.025, 0.006 + k * 0.08)], 0.024)
        ladder((sx / 2 + 0.002, 0, 0), (sx / 2 + 0.002, 0, floors * 0.08), (1, 0, 0), cage=False)
        hvac(-sx * 0.2, 0, floors * 0.08, 0.08, 0.06, 0.03)


def crane(x, y, reach, az, h=0.16):
    """Pedestal crane with a lattice boom."""
    with placed((x, y, 0), az):
        vcyl('Ped', 0.024, h, sides=16, m=M['yellow'], bevel=0.003)
        vcyl('PedFoot', 0.034, 0.012, sides=16, m=M['dark'])
        vcyl('Slew', 0.032, 0.012, z=h, sides=16, m=M['dark'])
        blk('Cab', 0.06, 0.05, 0.045, -0.004, 0, h + 0.012, m=M['yellow'], bevel=0.005)
        blk('Counter', 0.035, 0.055, 0.03, -0.045, 0, h + 0.016, m=M['dark'], bevel=0.003)
        window((0.0265, 0, h + 0.038), (1, 0, 0), 0.034, 0.022, M['cool'])
        z0, z1 = h + 0.03, h + 0.03 + reach * 0.62
        for s in (-1, 1):
            for u in (0, 0.018):
                post('Jib', (0.02, s * 0.013, z0 + u), (reach, s * 0.004, z1 + u * 0.4), 0.003, M['yellow'], 4)
        n = max(5, round(reach / 0.06))
        for k in range(n):
            a, b = k / n, (k + 1) / n
            p = lambda t, s, u: (0.02 + (reach - 0.02) * t, s * (0.013 - 0.009 * t), z0 + (z1 - z0) * t + u * (1 - 0.6 * t))
            for s in (-1, 1):
                post('JibX', p(a, s, 0), p(b, s, 0.018), 0.0016, M['yellow'], 3)
            post('JibY', p(a, -1, 0.018), p(b, 1, 0.018), 0.0016, M['yellow'], 3)
        post('AFrame', (-0.03, 0, h + 0.05), (-0.01, 0, h + 0.13), 0.004, M['yellow'], 5)
        post('Stay', (-0.01, 0, h + 0.13), (reach, 0, z1 + 0.006), 0.0014, M['dark'], 3)
        post('Rope', (reach, 0, z1), (reach, 0, 0.07), 0.0014, M['dark'], 3)
        blk('Hook', 0.014, 0.014, 0.02, reach, 0, 0.055, m=M['orange'], bevel=0.002)
        beacon(reach, 0, z1 + 0.008, 0.008)


# ── the facilities ────────────────────────────────────────────────────────

def o_deck():
    # Open deck: four marked places with their sockets, stores along the lanes, hose posts and a small crane.
    for x in (-0.25, 0.25):
        for y in (-0.25, 0.25):
            for sx, sy, dx, dy in ((0.34, 0.006, 0, -0.167), (0.34, 0.006, 0, 0.167), (0.006, 0.34, -0.167, 0), (0.006, 0.34, 0.167, 0)):
                blk('Mark', sx, sy, 0.0015, x + dx, y + dy, 0.0002, m=M['white'])
            for dx in (-0.12, 0.12):
                for dy in (-0.12, 0.12):
                    vcyl('Socket', 0.014, 0.006, x + dx, y + dy, 0, 10, m=M['dark'])
                    vcyl('SocketRing', 0.018, 0.003, x + dx, y + dy, 0, 10, m=M['steel'])
            blk('Service', 0.04, 0.03, 0.03, x * 0.32, y * 0.32, 0, m=M['white'], bevel=0.003)
            valve((x * 0.32, y * 0.32, 0.034), 0.004)
    hcyl('Main', 0.008, 0.86, z=0.012, axis='X', m=M['blue'], sides=8)
    hcyl('Main2', 0.008, 0.86, x=0, z=0.012, axis='Y', m=M['steel'], sides=8)
    crane(0.0, 0.42, 0.34, -2.3, 0.12)
    for i, (x, y, r) in enumerate(((-0.3, -0.24, 0.1), (0.29, 0.28, 1.5))):
        crate(x, y, 0.001, 0.08, 0.055, 0.05, M['white'] if i % 2 else M['orange'], r)
    crate(-0.3, -0.24, 0.052, 0.07, 0.05, 0.04, M['grey'], 0.25)


def o_seapad():
    # Eight-sided helideck: painted circle and cross, lamps flush with the edge, a safety net leaning out.
    r8 = 0.62 / math.cos(math.pi / 8)
    link(lathe('Pad', [(0.58, -DECK), (r8, -0.03), (r8, -0.006), (r8 - 0.008, 0.0)], 8, phase=math.pi / 8), M['dark'], smooth_angle=20)
    link(lathe('Top', [(0.0, 0.0), (r8 - 0.02, 0.0), (r8 - 0.02, 0.0015), (0.0, 0.0015)], 8, phase=math.pi / 8, cap_top=False, cap_bottom=False), M['grating'], smooth_angle=20)
    for r, w, m in ((0.40, 0.018, 'yellow'), (0.24, 0.008, 'white'), (0.565, 0.008, 'white')):
        link(lathe('Ring', [(r, 0.0018), (r + w, 0.0018), (r + w, 0.003), (r, 0.003)], 56, cap_top=False, cap_bottom=False), M[m])
    for s in (-1, 1):
        blk('Mark', 0.03, 0.2, 0.0015, x=s * 0.08, z=0.0018, m=M['white'])
    blk('MarkBar', 0.14, 0.03, 0.0015, z=0.0018, m=M['white'])
    for i in range(8):
        a = i / 8 * math.tau
        with placed((0, 0, 0), a):
            half = 0.62 * math.tan(math.pi / 8) - 0.012
            # Net frame.
            for y in (-half, 0, half):
                post('NetArm', (0.63, y, -0.02), (0.70, y, 0.012), 0.003, M['truss'], 4)
            post('NetEdge', (0.70, -half, 0.012), (0.70, half, 0.012), 0.003, M['orange'], 4)
            bm = bmesh.new()
            bm.faces.new([bm.verts.new(p) for p in ((0.63, -half, -0.021), (0.70, -half, 0.011), (0.70, half, 0.011), (0.63, half, -0.021))])
            link(mesh_obj('Net', bm), M['netting'], smooth_angle=20)
            for y in (-half * 0.6, half * 0.6):
                lamp_box('Edge', 0.602, y, 0.006, M['cool'], 0.011)
            blk('Tie', 0.05, 0.010, 0.002, 0.50, 0, 0.0018, m=M['dark'])
    # Fire monitors and a stair down at the way in.
    for s in (-1, 1):
        with placed((s * 0.33, -0.53, 0)):
            vcyl('Mon', 0.010, 0.035, sides=10, m=M['red2'])
            post('MonGun', (0, 0, 0.036), (-s * 0.02, 0.03, 0.05), 0.005, M['red2'], 6)
    post('Sock', (0.53, 0.30, 0), (0.53, 0.30, 0.13), 0.003, M['steel'], 5)
    o = lathe('Windsock', [(0.014, 0), (0.007, 0.07)], 10, cap_top=False, cap_bottom=False)
    o.location, o.rotation_euler = (0.53, 0.30, 0.122), (0, 1.8, 0.4)
    link(o, M['orange'])


def o_subhab():
    # The way down to the hull below: an airlock head over the trunk, winch frame, and the lift's machinery.
    vcyl('Coaming', 0.19, 0.022, sides=32, m=M['dark'], bevel=0.004)
    vcyl('Trunk', 0.145, 0.15, z=0.02, sides=32, m=M['white'], bevel=0.004)
    for z in (0.05, 0.10, 0.15):
        vcyl('Hoop', 0.152, 0.010, z=z, sides=32, m=M['grey'])
    link(lathe('Stripe', [(0.1465, 0.118), (0.1465, 0.136)], 32, cap_top=False, cap_bottom=False), M['orange'])
    dome('Head', 0.143, z=0.17, m=M['white'], squash=0.6, seg=32)
    vcyl('Hatch', 0.05, 0.012, z=0.248, sides=20, m=M['grey'], bevel=0.003)
    for k in range(6):
        a = k / 6 * math.tau + 0.5
        window((0.1455 * math.cos(a), 0.1455 * math.sin(a), 0.088), (math.cos(a), math.sin(a), 0), 0.026, 0.02, M['cool'])
    blk('Lock', 0.12, 0.09, 0.1, y=-0.18, z=0.004, m=M['white'], bevel=0.008)
    door((0, -0.2255, 0.006), (0, -1, 0), 0.05, 0.078)
    name('HAB', 0, -0.2255, 0.096, 0.012)
    # Lift frame over the hatch, with the sheaves.
    for x in (-0.18, 0.18):
        for y in (-0.05, 0.05):
            post('Leg', (x, y, 0), (x * 0.36, y * 0.4, 0.40), 0.006, M['yellow'], 6)
        post('LegX', (x, -0.05, 0), (x * 0.68, 0.035, 0.2), 0.003, M['yellow'], 4)
    blk('Head', 0.15, 0.05, 0.022, z=0.395, m=M['yellow'], bevel=0.003)
    hcyl('Sheave', 0.026, 0.012, z=0.385, axis='Y', sides=18, m=M['dark'])
    for x in (-0.024, 0.024):
        post('Cable', (x, 0, 0.385), (x, 0, 0.255), 0.0016, M['dark'], 3)
    beacon(0, 0, 0.417, 0.012)
    hcyl('Winch', 0.028, 0.08, x=0.21, y=0.17, z=0.034, axis='X', sides=18, m=M['steel'])
    for x in (0.168, 0.252):
        hcyl('WinchEnd', 0.036, 0.006, x=x, y=0.17, z=0.036, axis='X', sides=18, m=M['orange'])
    vtank('Air', 0.03, 0.14, -0.2, 0.18, 0, band=M['blue'])
    vtank('Air2', 0.03, 0.14, -0.13, 0.215, 0, band=M['blue'])
    pipe([(-0.2, 0.15, 0.03), (-0.2, 0.09, 0.03), (-0.12, 0.06, 0.03)], 0.006)


def o_otec():
    # Ocean thermal plant: evaporators and condensers round the cold-water riser, a turbine house in front.
    vcyl('RiserWell', 0.13, 0.03, y=0.06, sides=32, m=M['dark'], bevel=0.004)
    vcyl('Riser', 0.095, 0.36, y=0.06, z=0.02, sides=32, m=M['white'])
    for z in (0.09, 0.19, 0.29):
        vcyl('RiserRing', 0.103, 0.012, y=0.06, z=z, sides=32, m=M['grey'])
    link(lathe('RiserBand', [(0.0965, 0.215), (0.0965, 0.25)], 32, cap_top=False, cap_bottom=False), M['blue']).location = (0, 0.06, 0)
    link(lathe('RiserHead', [(0.115, 0), (0.115, 0.03), (0.06, 0.06), (0.0, 0.062)], 32), M['grey']).location = (0, 0.06, 0.375)
    rail([(0.105 * math.cos(k / 12 * math.tau), 0.06 + 0.105 * math.sin(k / 12 * math.tau), 0.405) for k in range(12)], 0.024, closed=True)
    ladder((0, 0.156, 0.02), (0, 0.156, 0.4), (0, 1, 0))
    for s in (-1, 1):
        for lvl, band in ((0.10, M['blue']), (0.27, M['orange'])):
            htank('Exchanger', 0.072, 0.44, s * 0.30, 0.09, lvl, 'Y', band=band)
            pipe([(s * 0.09, 0.09, lvl + 0.02), (s * 0.235, 0.09, lvl + 0.02)], 0.022, M['steel'], sides=12)
        for y in (-0.04, 0.22):
            for x in (0.215, 0.385):
                post('RackPost', (s * x, y, 0), (s * x, y, 0.215), 0.006, M['truss'], 5)
            blk('RackBeam', 0.18, 0.012, 0.012, s * 0.30, y, 0.205, m=M['truss'])
        pipe([(s * 0.30, -0.13, 0.29), (s * 0.30, -0.19, 0.29), (s * 0.30, -0.19, 0.16), (s * 0.13, -0.19, 0.16), (s * 0.13, -0.24, 0.14)], 0.018, M['white'], sides=10)
        pump(s * 0.42, -0.20, 0, 1.57, 1.3)
    hall(0.40, 0.19, 0.15, 0, -0.33, 0.004)
    name('OTEC', 0.0, -0.4255, 0.105, 0.028)
    shutter((-0.12, -0.4255, 0.006), (0, -1, 0), 0.075, 0.08, lit=True)
    for x in (0.02, 0.10):
        window((x, -0.4255, 0.055), (0, -1, 0), 0.05, 0.026)
    hvac(-0.08, -0.33, 0.154, 0.12, 0.09, 0.035, fans=2)
    vent(0.10, -0.30, 0.154)
    sphere_tank('Ammonia', 0.055, 0.0, 0.35, 0.085, legs=5)


def o_ironworks():
    # Settling tanks where dissolved iron falls out as rust, a filter press and the hydrogen shaft furnace.
    for x, y in ((-0.28, 0.27), (0.06, 0.27), (-0.28, -0.06)):
        r = 0.155
        link(lathe('Basin', [(r - 0.012, 0.0), (r, 0.0), (r, 0.11), (r + 0.007, 0.112), (r + 0.007, 0.122), (r - 0.012, 0.122), (r - 0.012, 0.0)], 36, cap_top=False, cap_bottom=False), M['white']).location = (x, y, 0)
        for z in (0.03, 0.07):
            link(lathe('Hoop', [(r, z - 0.004), (r + 0.004, z), (r, z + 0.004)], 36, cap_top=False, cap_bottom=False), M['grey']).location = (x, y, 0)
        vcyl('Sludge', r - 0.013, 0.006, x, y, 0.1, 36, m=M['rust'])
        # Weir trough and the turning rake's bridge.
        link(lathe('Weir', [(r - 0.032, 0.103), (r - 0.032, 0.114), (r - 0.026, 0.114), (r - 0.026, 0.103)], 36, cap_top=False, cap_bottom=False), M['grey']).location = (x, y, 0)
        blk('RakeBridge', 2 * r, 0.026, 0.006, x, y, 0.128, m=M['grating'], rz=0.6)
        c, s = math.cos(0.6), math.sin(0.6)
        for k in (-1, 1):
            rail([(x - r * c - k * 0.013 * s * -1, y - r * s - k * 0.013 * c, 0.134), (x + r * c - k * 0.013 * s * -1, y + r * s - k * 0.013 * c, 0.134)], 0.024)
        vcyl('RakeDrive', 0.018, 0.03, x, y, 0.134, 12, m=M['blue'], bevel=0.002)
    pipe([(-0.28, -0.22, 0.02), (-0.28, -0.29, 0.02), (-0.14, -0.29, 0.02)], 0.012, M['rust'])
    pipe([(-0.12, 0.27, 0.06), (-0.10, 0.27, 0.06)], 0.012, M['steel'])
    # Shaft furnace in its frame, gas main and stack.
    fx, fy = 0.31, -0.02
    link(lathe('Furnace', [(0.055, 0.05), (0.085, 0.13), (0.085, 0.26), (0.06, 0.38), (0.045, 0.41)], 24), M['grey'], smooth_angle=30).location = (fx, fy, 0)
    link(lathe('Hot', [(0.0865, 0.135), (0.0865, 0.150)], 24, cap_top=False, cap_bottom=False), M['warm']).location = (fx, fy, 0)
    for z in (0.18, 0.24, 0.33):
        vcyl('Band', 0.088 if z < 0.3 else 0.073, 0.010, fx, fy, z, 24, m=M['dark'])
    for sx in (-1, 1):
        for sy in (-1, 1):
            post('FrameLeg', (fx + sx * 0.12, fy + sy * 0.12, 0), (fx + sx * 0.12, fy + sy * 0.12, 0.44), 0.008, M['truss'], 6)
        for z in (0.0, 0.22):
            post('FrameX', (fx + sx * 0.12, fy - 0.12, z), (fx + sx * 0.12, fy + 0.12, z + 0.21), 0.004, M['truss'], 4)
            post('FrameX', (fx - 0.12, fy + sx * 0.12, z), (fx + 0.12, fy + sx * 0.12, z + 0.21), 0.004, M['truss'], 4)
    for z in (0.22, 0.44):
        for k in (-1, 1):
            blk('Floor', 0.26, 0.05, 0.006, fx, fy + k * 0.105, z, m=M['grating'])
            blk('FloorY', 0.05, 0.16, 0.006, fx + k * 0.105, fy, z, m=M['grating'])
        rail([(fx - 0.13, fy - 0.13, z + 0.006), (fx + 0.13, fy - 0.13, z + 0.006), (fx + 0.13, fy + 0.13, z + 0.006), (fx - 0.13, fy + 0.13, z + 0.006)], closed=True)
    ladder((fx + 0.13, fy, 0), (fx + 0.13, fy, 0.45), (1, 0, 0))
    pipe([(fx, fy, 0.40), (fx, fy, 0.50), (fx, 0.20, 0.50), (fx, 0.30, 0.50), (fx, 0.30, 0.02)], 0.018, M['foil'], sides=10)
    vcyl('Stack', 0.02, 0.62, 0.42, 0.34, 0, 16, m=M['white'])
    for z in (0.5, 0.56):
        vcyl('StackBand', 0.021, 0.025, 0.42, 0.34, z, 16, m=M['orange'])
    beacon(0.42, 0.34, 0.62, 0.01)
    # Filter press house and the iron waiting for the boat.
    hall(0.34, 0.17, 0.13, 0.03, -0.35, 0.004)
    name('FE', 0.13, -0.4355, 0.09, 0.03)
    shutter((-0.03, -0.4355, 0.006), (0, -1, 0), 0.09, 0.075, lit=True)
    hvac(0.03, -0.35, 0.134, 0.1, 0.07, 0.03)
    for i in range(3):
        for j in range(2):
            blk('Billet', 0.022, 0.12, 0.018, 0.30 + i * 0.032, -0.37, 0.002 + j * 0.02, m=M['dark'], bevel=0.002)
    blk('Skip', 0.10, 0.07, 0.045, -0.37, -0.38, 0.004, m=M['orange'], bevel=0.004)
    blk('SkipOre', 0.088, 0.058, 0.004, -0.37, -0.38, 0.047, m=M['rust'])


def o_magworks():
    # Seawater to magnesium: evaporators and a brine clarifier, then a long cell house with its bus bars.
    hall(0.88, 0.27, 0.17, 0, -0.27, 0.004)
    name('MG', -0.35, -0.4055, 0.10, 0.04)
    for k in range(5):
        x = -0.32 + k * 0.16
        # Roof monitors over the cells, their glow, and the chlorine take-off.
        blk('Monitor', 0.10, 0.20, 0.03, x, -0.27, 0.172, m=M['white'], bevel=0.004)
        for s in (-1, 1):
            link(box('MonGlow', (0.002, 0.17, 0.014), (x + s * 0.0505, -0.27, 0.188)), M['warm'])
        vcyl('Take', 0.010, 0.04, x, -0.20, 0.2, 10, m=M['steel'])
        window((x + 0.06, -0.4055, 0.06), (0, -1, 0), 0.05, 0.03, M['warm'])
    hcyl('ClMain', 0.016, 0.76, y=-0.20, z=0.245, sides=12, m=M['yellow'])
    pipe([(0.38, -0.20, 0.245), (0.45, -0.20, 0.245), (0.45, 0.08, 0.245), (0.45, 0.08, 0.02)], 0.014, M['yellow'], sides=8)
    # Transformers and bus bars.
    for k in range(3):
        x = 0.10 + k * 0.10
        blk('Trafo', 0.06, 0.07, 0.07, x, -0.06, 0.004, m=M['grey'], bevel=0.004)
        for s in (-1, 1):
            louvre((x + s * 0.031, -0.06, 0.04), (s, 0, 0), 0.05, 0.05, 4)
        for i in (-1, 0, 1):
            vcyl('Bushing', 0.004, 0.026, x + i * 0.018, -0.06, 0.074, 6, m=M['orange'])
    for i in (-1, 1):
        blk('Bus', 0.32, 0.006, 0.010, 0.2, -0.06 + i * 0.012, 0.10, m=M['foil'])
    # Clarifier and a pair of forced-circulation evaporators.
    x, y, r = -0.27, 0.18, 0.18
    link(lathe('Basin', [(r - 0.012, 0), (r, 0), (r, 0.12), (r + 0.007, 0.122), (r + 0.007, 0.132), (r - 0.012, 0.132), (r - 0.012, 0)], 40, cap_top=False, cap_bottom=False), M['white']).location = (x, y, 0)
    vcyl('Milk', r - 0.013, 0.006, x, y, 0.108, 40, m=M['salt'])
    blk('Bridge', 2 * r, 0.028, 0.006, x, y, 0.138, m=M['grating'], rz=-0.5)
    vcyl('Drive', 0.018, 0.03, x, y, 0.144, 12, m=M['blue'])
    ladder((x - 0.02, y - r - 0.002, 0), (x - 0.02, y - r - 0.002, 0.13), (0, -1, 0), cage=False)
    for k, h in ((0, 0.40), (1, 0.34)):
        vtank('Evap', 0.062, h, 0.06 + k * 0.17, 0.26, 0, legs=4, band=M['blue'], ladder_at=math.pi / 2)
        pipe([(0.06 + k * 0.17, 0.26, h + 0.03), (0.06 + k * 0.17, 0.26, h + 0.09), (0.145 + k * 0.17, 0.26, h + 0.09), (0.145 + k * 0.17, 0.26, 0.10), (0.17 + k * 0.17, 0.26, 0.10)], 0.012, M['steel'])
    pump(0.06, 0.12, 0, 0, 1.2)
    vtank('Water', 0.05, 0.2, 0.42, 0.36, 0, band=M['blue'])
    for i in range(4):
        blk('Ingot', 0.06, 0.018, 0.014, 0.34, 0.02 + i * 0.024, 0.002, m=M['steel'], bevel=0.002)


def o_algae():
    # Closed photobioreactor: racks of clear tubes between headers, a harvest house with its centrifuges.
    for rx in (-0.33, -0.11, 0.11):
        for i in range(3):
            for j in range(5):
                o = lathe('Tube', [(0.018, -0.28), (0.018, 0.28)], 8, cap_top=False, cap_bottom=False)
                o.location, o.rotation_euler = (rx + (i - 1) * 0.056, 0.13, 0.07 + j * 0.062), (math.pi / 2, 0, 0)
                link(o, M['algae'], smooth_angle=60)
        for y in (-0.16, 0.42):
            for i in range(3):
                vcyl('Header', 0.013, 0.32, rx + (i - 1) * 0.056, y, 0.04, 8, m=M['white'])
            blk('HeadLow', 0.17, 0.034, 0.03, rx, y, 0.012, m=M['grey'], bevel=0.003)
            blk('HeadTop', 0.17, 0.034, 0.02, rx, y, 0.355, m=M['white'], bevel=0.003)
        for y in (-0.02, 0.13, 0.28):
            for s in (-1, 1):
                post('Rack', (rx + s * 0.086, y, 0), (rx + s * 0.086, y, 0.37), 0.004, M['truss'], 4)
            blk('RackTop', 0.18, 0.008, 0.008, rx, y, 0.366, m=M['truss'])
            for j in range(5):
                post('Shelf', (rx - 0.086, y, 0.051 + j * 0.062), (rx + 0.086, y, 0.051 + j * 0.062), 0.0024, M['truss'], 3)
            blk('LampStrip', 0.15, 0.010, 0.006, rx, y + 0.07, 0.372, m=M['dark'])
            link(box('Grow', (0.14, 0.006, 0.003), (rx, y + 0.07, 0.3705)), M['growLight'])
    # Header main along the front, gas and nutrient tanks, and the harvest house.
    pipe([(-0.42, -0.205, 0.03), (0.24, -0.205, 0.03)], 0.014, M['blue'], sides=8)
    for rx in (-0.33, -0.11, 0.11):
        pipe([(rx, -0.205, 0.03), (rx, -0.16, 0.03)], 0.010, M['blue'], flanges=False)
        valve((rx, -0.205, 0.046), 0.006)
    hall(0.42, 0.18, 0.14, -0.16, -0.355, 0.004)
    name('BIO', -0.28, -0.4455, 0.10, 0.028)
    door((-0.12, -0.4455, 0.006), (0, -1, 0), 0.045, 0.075)
    for x in (-0.04, -0.20):
        window((x, -0.4455, 0.055), (0, -1, 0), 0.05, 0.028, M['growLight'])
    hvac(-0.2, -0.355, 0.144, 0.12, 0.09, 0.035, fans=2)
    vtank('CO2', 0.05, 0.30, 0.33, 0.33, 0, band=M['orange'], ladder_at=0)
    vtank('O2', 0.05, 0.30, 0.33, 0.19, 0, band=M['blue'])
    pipe([(0.33, 0.33, 0.33), (0.33, 0.33, 0.39), (0.11, 0.33, 0.39)], 0.008)
    for k in range(3):
        link(lathe('Cone', [(0.01, 0.03), (0.034, 0.08), (0.034, 0.14), (0.01, 0.155)], 16), M['steel']).location = (0.15 + k * 0.085, -0.34, 0)
        for a in (0.5, 2.6, 4.7):
            post('ConeLeg', (0.15 + k * 0.085 + 0.03 * math.cos(a), -0.34 + 0.03 * math.sin(a), 0), (0.15 + k * 0.085 + 0.03 * math.cos(a), -0.34 + 0.03 * math.sin(a), 0.09), 0.003, M['dark'], 4)
    pipe([(0.15, -0.34, 0.155), (0.15, -0.34, 0.18), (0.32, -0.34, 0.18), (0.32, -0.34, 0.155)], 0.006)
    pump(0.33, 0.02, 0, 0, 1.2)


def o_mine():
    # Vent mining rig: derrick on its substructure over the moonpool, pipe rack, slurry plant, quarters and a crane.
    n = 0.13
    blk('SubL', 0.03, 0.34, 0.07, -n, 0, 0, m=M['dark'], bevel=0.003)
    blk('SubR', 0.03, 0.34, 0.07, n, 0, 0, m=M['dark'], bevel=0.003)
    for y in (-0.15, 0.15):
        post('SubX', (-n, y, 0.005), (n, y, 0.065), 0.005, M['truss'], 5)
        post('SubX', (n, y, 0.005), (-n, y, 0.065), 0.005, M['truss'], 5)
    blk('DrillFloor', 0.36, 0.38, 0.010, z=0.07, m=M['grating'])
    rail([(-0.18, -0.19, 0.08), (0.18, -0.19, 0.08), (0.18, 0.19, 0.08), (-0.18, 0.19, 0.08)], 0.028, closed=True)
    # Wind walls round the floor, and the derrick over it.
    for s in (-1, 1):
        blk('WindWall', 0.008, 0.26, 0.085, s * 0.145, 0, 0.08, m=M['white'], bevel=0.002)
        blk('WallBand', 0.0095, 0.262, 0.012, s * 0.145, 0, 0.145, m=M['orange'])
    H, z0, w0, w1, bays = 0.74, 0.08, 0.13, 0.04, 8
    half = lambda t: w0 + (w1 - w0) * t
    for sx in (-1, 1):
        for sy in (-1, 1):
            post('DerrickLeg', (sx * w0, sy * w0, z0), (sx * w1, sy * w1, z0 + H), 0.0068, M['white'], 6)
    for k in range(bays):
        t0, t1 = k / bays, (k + 1) / bays
        a, b = half(t0), half(t1)
        za, zb = z0 + H * t0, z0 + H * t1
        for i in range(4):
            c, s = math.cos(i * math.pi / 2), math.sin(i * math.pi / 2)
            q = lambda u, v, z: (u * c - v * s, u * s + v * c, z)
            post('Girt', q(-b, -b, zb), q(b, -b, zb), 0.0036, M['white'], 4)
            if k or i % 2:
                post('Brace', q(-a, -a, za), q(b, -b, zb), 0.0028, M['white'], 4)
                post('Brace', q(a, -a, za), q(-b, -b, zb), 0.0028, M['white'], 4)
    top = z0 + H
    blk('Crown', 0.13, 0.11, 0.010, z=top, m=M['grating'])
    rail([(-0.065, -0.055, top + 0.01), (0.065, -0.055, top + 0.01), (0.065, 0.055, top + 0.01), (-0.065, 0.055, top + 0.01)], 0.024, closed=True)
    for x in (-0.018, 0.018):
        hcyl('CrownSheave', 0.022, 0.010, x=x, z=top + 0.022, axis='X', sides=16, m=M['orange'])
    beacon(0.05, 0.04, top + 0.034, 0.010)
    blk('Monkey', 0.16, 0.05, 0.005, 0, 0.075, z0 + H * 0.55, m=M['grating'])
    ladder((0, -w0 - 0.004, z0), (0, -w1 - 0.004, top), (0, -1, 0), cage=False)
    # Travelling block, top drive and the string.
    for x in (-0.010, 0.010):
        post('Line', (x, 0, top), (x, 0, 0.52), 0.0014, M['dark'], 3)
    blk('Block', 0.045, 0.03, 0.05, z=0.47, m=M['yellow'], bevel=0.004)
    blk('TopDrive', 0.05, 0.045, 0.06, z=0.40, m=M['blue'], bevel=0.004)
    vcyl('String', 0.007, 0.45, z=-0.03, sides=10, m=M['steel'])
    vcyl('Rotary', 0.035, 0.012, z=0.08, sides=20, m=M['orange'])
    vcyl('Riser', 0.030, 0.72, z=-0.72, sides=18, m=M['grey'])
    for z in (-0.2, -0.38, -0.56):
        vcyl('RiserFloat', 0.042, 0.10, z=z, sides=18, m=M['float'], bevel=0.005)
    # Pipe rack.
    for y in (0.26, 0.44):
        blk('RackBeam', 0.30, 0.012, 0.018, 0.02, y, 0.0, m=M['yellow'])
    for i in range(9):
        hcyl('Pipe', 0.012, 0.24, x=-0.10 + i * 0.03, y=0.35, z=0.03, axis='Y', sides=6, m=M['steel'] if i % 3 else M['float'])
    # Slurry plant: cyclones over the shaker, ore hoppers, two surge drums.
    for k in range(3):
        link(lathe('Cyclone', [(0.007, 0.07), (0.026, 0.13), (0.026, 0.17), (0.012, 0.18)], 14), M['grey']).location = (0.27 + k * 0.065, -0.08, 0)
    blk('CycloneFrame', 0.22, 0.012, 0.012, 0.335, -0.08, 0.13, m=M['yellow'])
    for x in (0.235, 0.435):
        post('CycloneLeg', (x, -0.08, 0), (x, -0.08, 0.14), 0.005, M['yellow'], 5)
    blk('Shaker', 0.2, 0.07, 0.035, 0.335, -0.08, 0.012, m=M['blue'], bevel=0.004)
    blk('ShakerOre', 0.17, 0.05, 0.004, 0.335, -0.08, 0.046, m=M['rust'])
    pipe([(0.03, 0.0, 0.05), (0.20, 0.0, 0.05), (0.20, -0.03, 0.05), (0.20, -0.03, 0.195), (0.40, -0.03, 0.195), (0.40, -0.07, 0.19)], 0.013, M['steel'], sides=8)
    for k in range(2):
        htank('Surge', 0.052, 0.24, 0.27 + k * 0.13, -0.32, 0.075, 'Y', band=M['orange'])
    for k in range(2):
        with placed((0.30 + k * 0.12, 0.09, 0)):
            blk('Hopper', 0.10, 0.09, 0.05, z=0.05, m=M['float'], bevel=0.004)
            blk('HopperOre', 0.088, 0.078, 0.006, z=0.096, m=M['dark'])
            for sx in (-1, 1):
                for sy in (-1, 1):
                    post('HopLeg', (sx * 0.042, sy * 0.036, 0), (sx * 0.042, sy * 0.036, 0.055), 0.004, M['dark'], 4)
    quarters(-0.33, -0.33, 0.28, 0.20, 3)
    name('RIG', -0.33, -0.4305, 0.223, 0.012)
    quarters(-0.36, 0.0, 0.16, 0.14, 1, 0.0)
    crane(0.41, 0.35, 0.40, 2.55, 0.17)
    crane(-0.41, 0.34, 0.30, -1.2, 0.13)


MODELS = {
    'O_raft': o_raft, 'O_raftS': o_raft_small, 'O_arkpetal': o_arkpetal, 'O_deck': o_deck, 'O_seapad': o_seapad, 'O_subhab': o_subhab,
    'O_otec': o_otec, 'O_ironworks': o_ironworks, 'O_magworks': o_magworks, 'O_algae': o_algae, 'O_mine': o_mine,
}
# These hang over the water; the rest stand on the deck.
OPEN = {'O_raft', 'O_raftS', 'O_arkpetal', 'O_seapad'}


def main():
    reset()
    make_materials()
    objs = {}
    for key, fn in MODELS.items():
        configure(ground=key not in OPEN, dust=0.0, split=0.0 if key in OPEN else 0.45)
        start = len(PARTS)
        fn()
        objs[key] = join(PARTS[start:], key)
    export_glb(list(objs.values()), 'ocean.glb')
    if not DO_RENDER:
        return
    # Contact sheet: every facility on a deck of its own.
    tops = [k for k in objs if k not in ('O_raft', 'O_raftS', 'O_arkpetal')]
    for i, k in enumerate(tops):
        at = ((i % 4) * 1.5, -(i // 4) * 1.7, 0.75)
        objs[k].location = at
        if k != 'O_seapad':
            base = objs['O_raftS' if k == 'O_subhab' else 'O_raft'].copy()
            bpy.context.collection.objects.link(base)
            base.location = at
    objs['O_raft'].location = objs['O_raftS'].location = objs['O_arkpetal'].location = (0, 60, 0)
    setup_render()
    bpy.data.materials['PreviewGround'].node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*srgb(0x2c4a5a), 1)
    camera((2.25, -7.4, 4.9), (2.25, -1.0, 0.75), lens=41)
    render('ocean_sheet', res=(2000, 1200))


if __name__ == '__main__':
    main()
