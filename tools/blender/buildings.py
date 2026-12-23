"""
Orbital Dawn: ground buildings kit, built from code.

Run headless (from the repo root):

    "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --factory-startup --python tools/blender/buildings.py

Outputs:
    src/models/buildings.glb   root meshes:
                                 B_<def>    one per building type (footprint about 1 x 1, base at y = 0)
                                 CraneMast  tower crane mast for building sites (base at y = 0)
                                 CraneJib   its slewing jib, pivot at the origin (the game puts it on top of the mast)
    docs/models/buildings_*.png preview renders

Contract (same as buildBuilding() in src/render/models.ts): one model unit is
about 60 m; the footprint stays inside -0.5..0.5 so neighbours on the 1.25 grid
keep a gap for roads and walkways. Blender is Z-up; here "front" is -Y (glTF +Z).
Hard sci-fi colony: regolith-shielded habitats, white pressure hulls, dark
industrial plant, gold foil only on hot or sensitive gear.
"""

import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from common import *  # noqa: E402,F403
from kit import *  # noqa: E402,F403
from kit import M  # noqa: E402

configure(tile=0.26, ao=0.13, ground=True, dust=0.07, split=0.2, wire=0.0036)


def make_materials():
    M['white'] = mat('White', srgb(0xe6e3dc), metal=0.05, rough=0.6)
    M['grey'] = mat('Grey', srgb(0x8a8f96), metal=0.3, rough=0.55)
    M['dark'] = mat('Dark', srgb(0x44484e), metal=0.3, rough=0.55)
    M['seam'] = mat('Seam', srgb(0x23262b), metal=0.3, rough=0.7)
    M['steel'] = mat('Steel', srgb(0xa8adb3), metal=0.85, rough=0.4)
    M['truss'] = mat('Truss', srgb(0x9aa0a6), metal=0.8, rough=0.45)
    M['grating'] = mat('Grating', srgb(0x5a5f66), metal=0.6, rough=0.6)
    M['decal'] = mat('Decal', srgb(0xd36a1f), metal=0.1, rough=0.55)
    M['yellow'] = mat('Yellow', srgb(0xd9a42c), metal=0.1, rough=0.55)
    M['red2'] = mat('RedPaint', srgb(0xa82c22), metal=0.1, rough=0.5)
    M['pumpBlue'] = mat('PumpBlue', srgb(0x2f5f8a), metal=0.2, rough=0.5)
    M['regolith'] = mat('Regolith', srgb(0x8a5a40), rough=1.0)
    M['bags'] = mat('Sandbags', srgb(0x9a7a60), rough=0.95)
    M['slab'] = mat('Slab', srgb(0x7a736b), rough=0.95)
    M['foil'] = mat('Foil', srgb(0xc99a3c), metal=1.0, rough=0.34)
    M['panel'] = mat('Solar', srgb(0x31477f), metal=0.35, rough=0.3)
    M['radiator'] = mat('Radiator', srgb(0xe9e6de), metal=0.05, rough=0.6)
    M['glass'] = mat('Glass', srgb(0x1c4a2a), rough=0.15, emit=srgb(0x6ff08a), emit_strength=1.6)
    M['warmGlass'] = mat('WarmGlass', srgb(0x4a3018), rough=0.15, emit=srgb(0xffc070), emit_strength=1.4)
    M['warm'] = mat('WarmLight', srgb(0x302010), rough=0.4, emit=srgb(0xffc070), emit_strength=3.0)
    M['cool'] = mat('CoolLight', srgb(0x0d1a22), rough=0.2, emit=srgb(0x9fe8ff), emit_strength=3.0)
    M['red'] = mat('RedLight', srgb(0x300808), rough=0.4, emit=srgb(0xff3030), emit_strength=5.0)
    M['reactor'] = mat('ReactorGlow', srgb(0x102030), rough=0.3, emit=srgb(0x66ccff), emit_strength=4.0)
    M['growLight'] = mat('GrowLight', srgb(0x301028), rough=0.4, emit=srgb(0xff7ad9), emit_strength=2.4)
    M['plant'] = mat('Plant', srgb(0x4f8a3c), rough=0.85)
    M['soil'] = mat('Soil', srgb(0x3b2a20), rough=1.0)
    M['clear'] = mat('ClearGlass', srgb(0xbfd8e0), metal=0.1, rough=0.06)
    M['clear']['alpha'] = 0.2
    M['clear']['double'] = 1


def out_at(a, r, z):
    """Point on a round wall and the way out of it."""
    return (r * math.cos(a), r * math.sin(a), z), (math.cos(a), math.sin(a), 0)


def module_h(name, r, L, x, y, z, rings=4, sides=28):
    """Lying pressure module along X: shell, dished ends, frames, end ports."""
    with placed((x, y, z)):
        e = r * 0.55
        prof = [(r * 0.30, -L / 2 - e), (r * 0.62, -L / 2 - e * 0.86), (r * 0.88, -L / 2 - e * 0.5), (r, -L / 2), (r, L / 2), (r * 0.88, L / 2 + e * 0.5), (r * 0.62, L / 2 + e * 0.86), (r * 0.30, L / 2 + e)]
        o = lathe(name, prof, sides)
        o.rotation_euler = (0, math.pi / 2, 0)
        link(o, M['white'], smooth_angle=50)
        for k in range(rings + 1):
            f = lathe('Frame', [(r, -0.006), (r + 0.006, -0.003), (r + 0.006, 0.003), (r, 0.006)], sides, cap_top=False, cap_bottom=False)
            f.rotation_euler = (0, math.pi / 2, 0)
            f.location = (-L / 2 + L * k / rings, 0, 0)
            link(f, M['grey'])
        for s in (-1, 1):
            hcyl('EndPort', r * 0.34, 0.02, x=s * (L / 2 + e + 0.004), sides=16, m=M['dark'], bevel=0.003)
            hcyl('EndHatch', r * 0.24, 0.02, x=s * (L / 2 + e + 0.010), sides=16, m=M['decal'], bevel=0.003)


# ── Buildings ─────────────────────────────────────────────────────────────

def b_outpost():
    slab('Slab', 0.9, 0.9)
    vcyl('Core', 0.3, 0.3, z=0.02, sides=40, m=M['white'], bevel=0.006)
    dome('Dome', 0.297, z=0.32, m=M['white'], squash=0.7, seg=40)
    link(lathe('Eave', [(0.298, 0.308), (0.308, 0.312), (0.308, 0.326), (0.296, 0.332)], 40, cap_top=False, cap_bottom=False), M['grey'])
    link(lathe('Stripe', [(0.3015, 0.262), (0.3015, 0.278)], 40, cap_top=False, cap_bottom=False), M['decal'])
    bag_ring(0.34, 4, gap=(-math.pi / 2, 0.36))
    for i in range(14):
        a = i / 14 * math.tau + 0.1
        if abs(math.sin(a) + 1) < 0.08:
            continue
        p, o = out_at(a, 0.300, 0.205)
        window(p, o, 0.055, 0.03)
    # Cupola on the crown, with a railed ring round it.
    vcyl('Cupola', 0.06, 0.045, z=0.515, sides=12, m=M['grey'], bevel=0.003)
    for i in range(6):
        p, o = out_at(i / 6 * math.tau + math.tau / 24, 0.058, 0.54)
        window(p, o, 0.03, 0.02, M['cool'])
    link(lathe('CupolaTop', [(0.066, 0), (0.05, 0.016), (0.001, 0.024)], 12), M['white']).location = (0, 0, 0.56)
    rail([(0.1 * math.cos(k / 14 * math.tau), 0.1 * math.sin(k / 14 * math.tau), 0.512) for k in range(14)], 0.024, closed=True)
    ladder((-0.21, 0.214, 0.12), (-0.21, 0.214, 0.335), (-0.7, 0.71, 0))
    # Airlock to the front with steps and lamps; suitports to the side with two suits' hatches.
    hcyl('Airlock', 0.075, 0.2, y=-0.36, z=0.105, axis='Y', m=M['white'], sides=24)
    for y in (-0.31, -0.375, -0.452):
        hcyl('LockRing', 0.081, 0.012, y=y, z=0.105, axis='Y', m=M['grey'], sides=24)
    door((0, -0.4605, 0.055), (0, -1, 0), 0.056, 0.082)
    blk('Porch', 0.13, 0.05, 0.03, y=-0.478, z=0.02, m=M['grating'])
    blk('Suitports', 0.1, 0.17, 0.12, x=0.355, z=0.02, m=M['grey'], bevel=0.008)
    for y in (-0.042, 0.042):
        with on((0.406, y, 0.085), (1, 0, 0)):
            link(box('SuitHatch', (0.045, 0.008, 0.07), (0, 0, 0)), M['white'], bevel=0.004)
            link(box('SuitRim', (0.055, 0.004, 0.08), (0, 0.001, 0)), M['decal'], bevel=0.002)
    # Mast: beacon, whip aerials and a tracking dish.
    lattice_tower('Mast', 0.05, 0.5, 0.22, 0.2, 0.3, bays=7, r=0.0035, climb=False)
    beacon(0.22, 0.2, 0.8, 0.02)
    dish_antenna((0.22, 0.165, 0.7), 0.06, 1.2)
    post('Whip', (0.235, 0.215, 0.8), (0.235, 0.215, 0.92), 0.0022, M['steel'], 4)
    # Radiators on a loop, life-support plant and gas bottles at the back.
    for y in (0.02, 0.2):
        blk('Rad', 0.012, 0.16, 0.17, x=-0.41, y=y, z=0.045, m=M['radiator'], bevel=0.002)
        for s in (-1, 1):
            post('RadLeg', (-0.41, y + s * 0.06, 0.02), (-0.41, y + s * 0.06, 0.05), 0.004)
    pipe([(-0.41, 0.11, 0.05), (-0.36, 0.11, 0.05), (-0.36, 0.11, 0.12), (-0.28, 0.08, 0.12)], 0.007)
    hvac(0.0, 0.4, 0.02, 0.16, 0.08, 0.06, fans=2)
    for k in range(4):
        vtank(f'Bottle{k}', 0.018, 0.085, 0.2 + k * 0.042, 0.4, 0.02)
    cable_tray((-0.4, -0.4), (-0.12, -0.4), 0.03)
    crate(-0.34, -0.33, 0.02, 0.09, 0.055, 0.05, rz=0.3)
    crate(0.36, -0.36, 0.02, 0.07, 0.05, 0.045, M['white'], rz=-0.2)


def b_habitat():
    slab('Slab', 0.96, 0.66)
    module_h('Hull', 0.19, 0.58, 0, 0, 0.235, rings=5)
    # Bulldozed soil on both long sides, for shielding, held back by sandbags at the ends.
    for s in (-1, 1):
        mound(f'Berm{s}', 0.84, 0.30, 0.25, y=s * 0.205, rough=0.10, flat=0.45, rings=8)
    for s in (-1, 1):
        for c in range(3):
            for k in range(2):
                bag(s * 0.405, -0.27 + k * 0.08 + 0.02 * (c % 2), 0.034 + c * 0.026, math.pi / 2)
                bag(s * 0.405, 0.18 + k * 0.08 + 0.02 * (c % 2), 0.034 + c * 0.026, math.pi / 2)
    for k in range(5):
        x = -0.232 + k * 0.116
        for s in (-1, 1):
            window((x, s * 0.1545, 0.352), (0, s * 0.79, 0.61), 0.06, 0.03)
    # Service ridge on top: walkway, vents, aerial, skylights.
    blk('Walk', 0.52, 0.045, 0.006, z=0.432, m=M['grating'])
    rail([(-0.26, -0.022, 0.438), (0.26, -0.022, 0.438), (0.26, 0.022, 0.438), (-0.26, 0.022, 0.438)], 0.024, closed=True)
    for x in (-0.2, 0.0, 0.2):
        vent(x, 0.055, 0.41, 0.035, 0.009)
    dish_antenna((0.27, 0.0, 0.46), 0.035, 0.9)
    # Airlock at one end, plant at the other.
    blk('Lock', 0.09, 0.14, 0.15, x=0.44, z=0.02, m=M['white'], bevel=0.01)
    door((0.4855, 0, 0.03), (1, 0, 0), 0.055, 0.082)
    light('LockLight', 0.45, -0.075, 0.13)
    hvac(-0.445, 0, 0.02, 0.07, 0.16, 0.07, fans=1)
    pipe([(-0.44, 0.08, 0.05), (-0.44, 0.13, 0.05), (-0.36, 0.13, 0.2), (-0.3, 0.1, 0.32)], 0.007)
    vtank('Water', 0.035, 0.12, -0.44, -0.18, 0.02, band=M['pumpBlue'])
    rocks(16, 0.40, 0.5, 0.014, squash=(1, 0.75))


def b_berm():
    mound('Mound', 0.94, 0.86, 0.25, rough=0.10, seg=40, rings=11, flat=0.35)
    # Portal cut into the slope: wing walls, a deep frame and the airlock door.
    blk('Portal', 0.17, 0.2, 0.14, y=-0.33, m=M['white'], bevel=0.008)
    for s in (-1, 1):
        o = blk('Wing', 0.02, 0.17, 0.13, x=s * 0.115, y=-0.40, m=M['slab'], bevel=0.004)
        o.rotation_euler = (0, 0, s * 0.28)
        for c in range(3):
            for k in range(2):
                bag(s * (0.175 + k * 0.07), -0.38 + k * 0.028, 0.014 + c * 0.026, s * 0.35)
    blk('Hood', 0.21, 0.05, 0.016, y=-0.445, z=0.137, m=M['dark'], bevel=0.003)
    blk('Apron', 0.2, 0.08, 0.012, y=-0.455, m=M['slab'], bevel=0.003)
    door((0, -0.4305, 0.012), (0, -1, 0), 0.07, 0.09)
    for s in (-1, 1):
        lamp_box('HoodLamp', s * 0.075, -0.463, 0.132, M['warm'], 0.012)
    # What sticks out of the soil: skylight tubes, vents, an escape hatch, a mast.
    for k, (x, y) in enumerate([(0.17, 0.05), (-0.17, 0.06), (0.0, 0.2)]):
        vcyl(f'Sky{k}', 0.036, 0.05, x, y, 0.19, 16, m=M['white'], bevel=0.003)
        link(lathe('SkyLens', [(0.031, 0), (0.024, 0.010), (0.001, 0.015)], 16), M['cool']).location = (x, y, 0.24)
    for x, y in ((0.08, 0.1), (-0.07, 0.11), (0.26, 0.16)):
        vent(x, y, 0.18, 0.08, 0.011)
    vcyl('Escape', 0.034, 0.03, -0.05, -0.08, 0.235, 14, m=M['decal'], bevel=0.003)
    post('Mast', (-0.27, 0.12, 0.12), (-0.27, 0.12, 0.42), 0.005, M['truss'])
    beacon(-0.27, 0.12, 0.42, 0.01)
    # Heat rejection beside the mound.
    for k in range(3):
        blk('Rad', 0.09, 0.008, 0.09, x=0.33 + k * 0.0, y=0.29 + k * 0.045, z=0.02, m=M['radiator'])
    pipe([(0.33, 0.27, 0.03), (0.33, 0.2, 0.05), (0.27, 0.12, 0.14)], 0.006)
    # Bulldozed tracks edge the slope with loose rock.
    rocks(34, 0.36, 0.49, 0.02, squash=(1, 0.95))


def b_solar():
    # Three rows of tilted modules on torque tubes, each row with its drive, wired to an inverter.
    for r in range(3):
        y = -0.32 + r * 0.31
        with placed((-0.02, y, 0.105)):
            hcyl('Torque', 0.006, 0.88, sides=8, m=M['steel'])
            with placed(matrix=Matrix.Rotation(-0.35, 4, 'X')):
                for c in range(4):
                    x = -0.33 + c * 0.22
                    link(box('Cells', (0.206, 0.25, 0.004), (x, 0, 0.012)), M['panel'])
                    for s in (-1, 1):
                        link(box('EdgeY', (0.212, 0.005, 0.009), (x, s * 0.1275, 0.011)), M['steel'])
                        link(box('EdgeX', (0.005, 0.25, 0.009), (x + s * 0.1035, 0, 0.011)), M['steel'])
                    link(box('Split', (0.206, 0.003, 0.006), (x, 0, 0.012)), M['steel'])
                    link(box('Back', (0.02, 0.22, 0.008), (x, 0, 0.004)), M['dark'])
        for c in range(5):
            x = -0.45 + c * 0.215
            post('Post', (x, y, 0), (x, y, 0.105), 0.006, M['grey'], 6)
            blk('Foot', 0.035, 0.035, 0.012, x, y, m=M['slab'], bevel=0.003)
        blk('Drive', 0.02, 0.024, 0.03, x=-0.02, y=y, z=0.082, m=M['decal'], bevel=0.002)
        cable_tray((-0.46, y + 0.02), (0.43, y + 0.02), 0.012)
    cable_tray((0.46, -0.32), (0.46, 0.36), 0.012)
    blk('InvPad', 0.13, 0.11, 0.014, x=0.43, y=0.435, m=M['slab'], bevel=0.003)
    hvac(0.43, 0.435, 0.014, 0.1, 0.07, 0.06)
    rocks(10, 0.44, 0.5, 0.012)


def b_reactor():
    slab('Slab', 0.62, 0.62)
    link(lathe('Vessel', [(0.10, 0.02), (0.135, 0.04), (0.14, 0.06), (0.14, 0.24), (0.125, 0.275), (0.08, 0.295)], 32), M['white'], smooth_angle=40)
    for z in (0.10, 0.17, 0.235):
        link(lathe('Hoop', [(0.14, z - 0.005), (0.147, z - 0.004), (0.147, z + 0.004), (0.14, z + 0.005)], 32, cap_top=False, cap_bottom=False), M['grey'])
    vcyl('Head', 0.098, 0.018, z=0.285, sides=28, m=M['dark'], bevel=0.003)
    for i in range(16):
        a = i / 16 * math.tau
        vcyl('Stud', 0.004, 0.012, 0.088 * math.cos(a), 0.088 * math.sin(a), 0.301, 6, m=M['steel'])
    vcyl('Core', 0.052, 0.014, z=0.303, sides=20, m=M['reactor'])
    for i in range(7):
        a = i / 6 * math.tau
        q = 0.0 if i == 6 else 0.032
        vcyl('Rod', 0.006, 0.055, q * math.cos(a), q * math.sin(a), 0.312, 8, m=M['steel'])
        vcyl('RodMotor', 0.009, 0.018, q * math.cos(a), q * math.sin(a), 0.36, 8, m=M['decal'])
    berm_ring('Berm', 0.15, 0.285, 0.15, seg=48)
    # Six radiator wings, each with its coolant loop, header and stays.
    for i in range(6):
        a = i / 6 * math.tau
        with placed((0, 0, 0), a):
            for k in range(3):
                link(box('Fin', (0.088, 0.008, 0.33), (0.268 + k * 0.093, 0, 0.225)), M['radiator'], bevel=0.0015)
            for z in (0.055, 0.395):
                hcyl('Header', 0.007, 0.285, x=0.361, z=z, m=M['steel'], sides=8)
            pipe([(0.13, 0.014, 0.2), (0.19, 0.014, 0.2), (0.215, 0.0, 0.2), (0.215, 0.0, 0.395), (0.23, 0.0, 0.395)], 0.007)
            pipe([(0.13, -0.014, 0.12), (0.19, -0.014, 0.12), (0.213, 0.0, 0.055), (0.23, 0.0, 0.055)], 0.007, M['decal'])
            post('FinLeg', (0.40, 0, 0), (0.40, 0, 0.06), 0.006)
            for s in (-1, 1):
                post('Stay', (0.40, s * 0.05, 0), (0.40, 0, 0.3), 0.0018, M['steel'], 4)
    # Exclusion fence with warning posts.
    n = 24
    ring = [(0.487 * math.cos(k / n * math.tau + 0.13), 0.487 * math.sin(k / n * math.tau + 0.13), 0) for k in range(n)]
    rail(ring, 0.05, closed=True, r=0.0014)
    for k in range(0, n, 4):
        lamp_box('FenceLamp', ring[k][0], ring[k][1], 0.056, M['red'], 0.009)
    pump(0.24, 0.13, 0.02, 0.6)
    pump(-0.24, 0.13, 0.02, 2.5)


def b_rectenna():
    # A field of dipole panels on tilted frames, summed by feed lines into the converter mast.
    n = 7
    for i in range(n):
        for j in range(n):
            if i == n // 2 and j == n // 2:
                continue
            x, y = -0.405 + i * 0.135, -0.405 + j * 0.135
            with placed((x, y, 0.052), matrix=Matrix.Translation((x, y, 0.052)) @ Matrix.Rotation(-0.12, 4, 'X')):
                for s in (-1, 1):
                    link(box('FrameX', (0.124, 0.004, 0.005), (0, s * 0.06, 0)), M['truss'])
                    link(box('FrameY', (0.004, 0.124, 0.005), (s * 0.06, 0, 0)), M['truss'])
                for k in range(5):
                    link(box('Dipole', (0.116, 0.0035, 0.003), (0, -0.046 + k * 0.023, 0.004)), M['foil'])
                link(box('Diode', (0.012, 0.116, 0.004), (0, 0, 0.001)), M['seam'])
            post('Leg', (x, y, 0), (x, y, 0.052), 0.004, M['grey'], 5)
    for k in range(n + 1):
        cable_tray((-0.4725 + k * 0.135, -0.46), (-0.4725 + k * 0.135, 0.46), 0.010) if k in (2, 5) else None
    blk('HubPad', 0.12, 0.12, 0.014, m=M['slab'], bevel=0.003)
    lattice_tower('Mast', 0.05, 0.3, z=0.014, bays=5, r=0.0035, climb=False)
    blk('Rx', 0.075, 0.075, 0.05, z=0.314, m=M['foil'], bevel=0.005)
    for a in range(4):
        with placed((0, 0, 0.339), a * math.pi / 2):
            louvre((0, -0.038, 0), (0, -1, 0), 0.05, 0.03, 4)
    beacon(0, 0, 0.364, 0.012)
    blk('Conv', 0.1, 0.05, 0.05, y=-0.025 + 0.0, z=0.014, m=M['white'], bevel=0.004)


def b_icemine():
    slab('Slab', 0.74, 0.66)
    # Process house with a cab, control window, roof plant.
    blk('Body', 0.34, 0.24, 0.17, x=-0.06, y=0.0, z=0.02, m=M['white'], bevel=0.008)
    blk('Plinth', 0.35, 0.25, 0.03, x=-0.06, z=0.02, m=M['dark'], bevel=0.003)
    blk('RoofEdge', 0.35, 0.25, 0.008, x=-0.06, z=0.188, m=M['grey'], bevel=0.002)
    blk('Cab', 0.13, 0.13, 0.085, x=-0.145, y=-0.05, z=0.196, m=M['grey'], bevel=0.008)
    window((-0.145, -0.1155, 0.245), (0, -1, 0), 0.085, 0.036, M['cool'])
    window((-0.2105, -0.05, 0.245), (-1, 0, 0), 0.07, 0.036, M['cool'])
    roof_rail(-0.23, 0.105, -0.115, 0.115, 0.196)
    hvac(0.03, 0.04, 0.196, 0.1, 0.08, 0.04)
    door((-0.16, -0.1255, 0.02), (0, -1, 0), 0.05, 0.075)
    louvre((-0.03, -0.121, 0.13), (0, -1, 0), 0.08, 0.05)
    panel_box((0.05, -0.121, 0.12), (0, -1, 0))
    # Drill rig: a leaning lattice boom over the borehole, head on a carriage, cuttings round the collar.
    a, b = Vector((0.10, 0, 0.19)), Vector((0.345, 0, 0.66))
    d = (b - a).normalized()
    u = Vector((0, 1, 0))
    v = d.cross(u)
    for s in (-1, 1):
        for t in (-1, 1):
            post('Boom', a + u * s * 0.022 + v * t * 0.016, b + u * s * 0.014 + v * t * 0.010, 0.0045, M['decal'], 5)
    for k in range(9):
        p, q = a.lerp(b, k / 9), a.lerp(b, (k + 1) / 9)
        for s in (-1, 1):
            post('BoomWeb', p + u * 0.02 * s + v * 0.015 * (-1) ** k, q + u * 0.018 * s - v * 0.013 * (-1) ** k, 0.0022, M['decal'], 4)
        post('BoomX', p + u * 0.021 + v * 0.015, p - u * 0.021 + v * 0.015, 0.0022, M['decal'], 4)
    for s in (-1, 1):
        post('Mast', (0.36, s * 0.026, 0.02), (0.36, s * 0.026, 0.7), 0.006, M['truss'])
    for k in range(12):
        post('MastX', (0.36, -0.026, 0.05 + k * 0.055), (0.36, 0.026, 0.05 + k * 0.055), 0.003, M['truss'], 4)
    blk('Crown', 0.05, 0.075, 0.025, x=0.36, z=0.69, m=M['dark'], bevel=0.004)
    hcyl('Sheave', 0.018, 0.02, x=0.36, z=0.725, axis='Y', m=M['steel'], sides=14)
    blk('Head', 0.055, 0.06, 0.07, x=0.375, z=0.40, m=M['decal'], bevel=0.006)
    hcyl('HeadMotor', 0.018, 0.05, x=0.405, z=0.435, m=M['pumpBlue'], sides=12)
    post('String', (0.375, 0, 0.0), (0.375, 0, 0.4), 0.009, M['steel'], 8)
    for k in range(6):
        vcyl('Joint', 0.012, 0.012, 0.375, 0, 0.05 + k * 0.06, 8, m=M['dark'])
    post('Hoist', (0.36, 0, 0.72), (0.375, 0, 0.47), 0.0018, M['dark'], 4)
    vcyl('Collar', 0.035, 0.03, 0.375, 0, 0.02, 14, m=M['grey'], bevel=0.003)
    mound('Cuttings', 0.17, 0.2, 0.05, 0.42, 0.13, M['regolith'], seg=18, rings=5)
    # Spare pipe rack, crusher hopper on legs, conveyor, melt tank and pumps.
    for k in range(5):
        hcyl('Pipe', 0.008, 0.24, x=0.22, y=-0.24 - k * 0.018, z=0.036, m=M['steel'], sides=8)
    vcyl('Hopper', 0.045, 0.09, 0.05, -0.245, 0.075, 16, r2=0.085, m=M['grey'])
    for k in range(4):
        q = k / 4 * math.tau + math.pi / 4
        post('HopLeg', (0.05 + 0.065 * math.cos(q), -0.245 + 0.065 * math.sin(q), 0.02), (0.05 + 0.06 * math.cos(q), -0.245 + 0.06 * math.sin(q), 0.12), 0.005)
    vtank('Tank', 0.10, 0.25, -0.27, 0.215, 0.02, ladder_at=math.pi * 0.9, band=M['pumpBlue'])
    vtank('Tank2', 0.055, 0.18, -0.11, 0.235, 0.02, band=M['pumpBlue'], legs=3)
    pipe([(-0.17, 0.2, 0.06), (-0.14, 0.17, 0.06), (-0.14, 0.12, 0.06)], 0.008)
    pump(0.07, 0.24, 0.02)
    pipe([(-0.055, 0.235, 0.08), (0.0, 0.235, 0.08), (0.043, 0.24, 0.085)], 0.006)
    light('Work', 0.33, -0.03, 0.62, M['cool'], 0.018)


def b_atmo():
    slab('Slab', 0.8, 0.7)
    blk('Body', 0.44, 0.32, 0.23, x=-0.06, z=0.02, m=M['white'], bevel=0.008)
    blk('Plinth', 0.45, 0.33, 0.03, x=-0.06, z=0.02, m=M['dark'], bevel=0.003)
    blk('Parapet', 0.452, 0.332, 0.010, x=-0.06, z=0.246, m=M['grey'], bevel=0.002)
    for k in range(4):
        blk('Pilaster', 0.012, 0.336, 0.2, x=-0.26 + k * 0.133, z=0.05, m=M['grey'], bevel=0.002)
    # Compressor intakes: filtered towers with louvred heads and rain-hat cowls.
    for k in range(3):
        x = -0.2 + k * 0.14
        vcyl(f'Intake{k}', 0.042, 0.2, x, 0.06, 0.256, 20, m=M['white'])
        for z in (0.30, 0.37):
            vcyl('Hoop', 0.045, 0.006, x, 0.06, z, 20, m=M['grey'])
        for j in range(5):
            vcyl('Louvre', 0.052 - 0.0, 0.004, x, 0.06, 0.456 + j * 0.011, 20, m=M['dark'])
        vcyl('Filter', 0.040, 0.05, x, 0.06, 0.455, 16, m=M['seam'])
        link(lathe('Cowl', [(0.062, 0), (0.058, 0.010), (0.02, 0.026), (0.001, 0.028)], 20), M['decal']).location = (x, 0.06, 0.507)
        pipe([(x, 0.105, 0.29), (x, 0.13, 0.29), (x, 0.13, 0.26)], 0.008, flanges=False)
    roof_rail(-0.275, 0.155, -0.155, 0.155, 0.256)
    hvac(-0.17, -0.09, 0.256, 0.12, 0.08, 0.04, fans=2)
    # Heat-exchanger bank with headers, gas bottles, cold box.
    for k in range(7):
        blk(f'HX{k}', 0.008, 0.22, 0.17, x=0.205 + k * 0.027, y=-0.02, z=0.045, m=M['radiator'])
    for y in (-0.12, 0.08):
        for z in (0.06, 0.205):
            hcyl('HXHead', 0.008, 0.19, x=0.286, y=y, z=z, m=M['steel'], sides=8)
            blk('HXLeg', 0.008, 0.008, 0.045, x=0.2 + (z > 0.1) * 0.17, y=y, z=0.02, m=M['dark'])
    for k in range(3):
        vtank(f'Gas{k}', 0.04, 0.19, 0.17 + k * 0.095, 0.25, 0.02, band=(M['pumpBlue'], M['decal'], M['red2'])[k])
    pipe([(0.17, 0.25, 0.225), (0.17, 0.25, 0.245), (0.36, 0.25, 0.245), (0.36, 0.25, 0.225)], 0.006, flanges=False)
    pump(-0.24, 0.24, 0.02)
    pump(-0.1, 0.24, 0.02)
    door((-0.18, -0.1655, 0.02), (0, -1, 0), 0.055, 0.08)
    window((-0.06, -0.161, 0.17), (0, -1, 0), 0.07, 0.03)
    louvre((0.08, -0.161, 0.14), (0, -1, 0), 0.09, 0.09, 8)
    panel_box((-0.115, -0.161, 0.1), (0, -1, 0))
    ladder((-0.285, 0.0, 0.03), (-0.285, 0.0, 0.26), (-1, 0, 0))
    crate(0.27, -0.27, 0.02, rz=0.1)


def b_greenhouse():
    # Pressurised barrel vault: glazing between white arches and purlins, solid end walls,
    # four planted beds inside under pink grow bars. Drawn see-through in the game.
    slab('Slab', 0.98, 0.72, 0.014)
    L, Rr, y0 = 0.82, 0.28, 0.036
    blk('Foot', L + 0.05, 2 * Rr + 0.05, 0.022, z=0.014, m=M['dark'], bevel=0.003)
    blk('Floor', L, 2 * Rr - 0.01, 0.002, z=0.036, m=M['grating'])
    for j, y in enumerate((-0.185, -0.066, 0.066, 0.185)):
        blk('Trough', L - 0.08, 0.075, 0.03, y=y, z=y0, m=M['white'], bevel=0.003)
        blk('Soil', L - 0.09, 0.065, 0.004, y=y, z=y0 + 0.028, m=M['soil'])
        tall = 0.055 + 0.05 * (1 - abs(y) / 0.2)
        for k in range(13):
            x = -L / 2 + 0.075 + k * (L - 0.15) / 12
            # A plant: three crossed leaf fans, leaning their own way.
            hgt = tall * (0.75 + 0.45 * R.random())
            for q in range(3):
                bm = bmesh.new()
                w = 0.026 + 0.010 * R.random()
                vs = [bm.verts.new(v) for v in ((-0.004, 0, 0), (0.004, 0, 0), (w, 0.008, hgt * 0.55), (w * 0.45, 0.003, hgt), (-w * 0.45, -0.003, hgt * 0.95), (-w, -0.008, hgt * 0.5))]
                bm.faces.new(vs)
                bm.faces.new(list(reversed([bm.verts.new(v.co) for v in vs])))
                o = mesh_obj('Leaf', bm)
                o.location = (x, y, y0 + 0.03)
                o.rotation_euler = (0, 0, q * 1.05 + R.random())
                link(o, M['plant'])
    for y in (-0.125, 0.0, 0.125):
        blk('Grow', L - 0.1, 0.012, 0.006, y=y, z=y0 + 0.205, m=M['growLight'])
        blk('GrowTop', L - 0.1, 0.018, 0.004, y=y, z=y0 + 0.212, m=M['white'])
    segs = 22
    bm = bmesh.new()
    rows = [[bm.verts.new((x, Rr * math.cos(math.pi * i / segs), Rr * math.sin(math.pi * i / segs) + y0)) for i in range(segs + 1)] for x in (-L / 2, L / 2)]
    for i in range(segs):
        bm.faces.new((rows[0][i], rows[1][i], rows[1][i + 1], rows[0][i + 1]))
    link(mesh_obj('Glazing', bm), M['clear'], smooth_angle=30)

    def arch(x, r, t, d, m):
        """Half ring across the vault."""
        bm = bmesh.new()
        prev = None
        for i in range(segs + 1):
            a = math.pi * i / segs
            ring = [bm.verts.new((x + dx, (r + dr) * math.cos(a), (r + dr) * math.sin(a) + y0)) for dx, dr in ((-d, 0), (d, 0), (d, t), (-d, t))]
            if prev:
                for k in range(4):
                    bm.faces.new((prev[k], prev[(k + 1) % 4], ring[(k + 1) % 4], ring[k]))
            prev = ring
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        link(mesh_obj('Arch', bm), m, smooth_angle=30)
    for k in range(9):
        arch(-L / 2 + k * L / 8, Rr - 0.004, 0.012, 0.005, M['white'])
    for i in range(1, 8):
        a = math.pi * i / 8
        o = box('Purlin', (L, 0.006, 0.006), (0, (Rr + 0.002) * math.cos(a), (Rr + 0.002) * math.sin(a) + y0), (a, 0, 0))
        link(o, M['white'])
    for s in (-1, 1):
        bm = bmesh.new()
        for x, flip in ((s * (L / 2 + 0.012), s < 0), (s * L / 2, s > 0)):
            vs = [bm.verts.new((x, (Rr + 0.008) * math.cos(math.pi * i / segs), (Rr + 0.008) * math.sin(math.pi * i / segs) + y0)) for i in range(segs + 1)]
            f = bm.faces.new(vs)
            if flip:
                f.normal_flip()
        link(mesh_obj('EndWall', bm), M['white'])
        arch(s * (L / 2 + 0.008), Rr, 0.014, 0.009, M['grey'])
        for y in (-0.15, 0.15):
            window((s * (L / 2 + 0.013), y, y0 + 0.1), (s, 0, 0), 0.06, 0.05, M['growLight'])
    blk('Lock', 0.075, 0.13, 0.145, x=L / 2 + 0.045, z=0.02, m=M['white'], bevel=0.008)
    door((L / 2 + 0.083, 0, 0.022), (1, 0, 0), 0.055, 0.08)
    # Service end: water, nutrient tanks, heat exchanger; ridge vents.
    vtank('Water', 0.034, 0.13, -L / 2 - 0.045, -0.2, 0.014, band=M['pumpBlue'])
    vtank('Feed', 0.022, 0.1, -L / 2 - 0.045, -0.13, 0.014, band=M['plant'])
    hvac(-L / 2 - 0.047, 0.13, 0.014, 0.06, 0.15, 0.06)
    pipe([(-L / 2 - 0.045, -0.2, 0.16), (-L / 2 - 0.045, -0.2, 0.19), (-L / 2 - 0.045, -0.05, 0.19), (-L / 2, -0.05, 0.19)], 0.006)
    for x in (-0.25, 0.0, 0.25):
        blk('Ridge', 0.09, 0.03, 0.014, x=x, z=y0 + Rr + 0.004, m=M['grey'], bevel=0.003)


def b_sabatier():
    slab('Slab', 0.92, 0.74)
    sphere_tank('Methane', 0.14, -0.23, 0.14, 0.2, band=M['decal'])
    sphere_tank('Oxygen', 0.14, 0.22, 0.14, 0.2, band=M['pumpBlue'])
    # Reactor skid: four catalyst beds in a frame, heat recovery, column.
    blk('Skid', 0.36, 0.2, 0.016, x=-0.05, y=-0.21, z=0.02, m=M['dark'], bevel=0.002)
    for k in range(4):
        vtank(f'Bed{k}', 0.032, 0.17, -0.18 + k * 0.075, -0.18, 0.036, M['foil'] if k % 2 else M['steel'])
    pipe([(-0.18, -0.18, 0.215), (-0.18, -0.18, 0.235), (0.045, -0.18, 0.235), (0.045, -0.18, 0.215)], 0.007, flanges=False)
    pipe([(-0.105, -0.18, 0.215), (-0.105, -0.18, 0.235)], 0.007)
    for x in (-0.225, 0.09):
        for y in (-0.3, -0.125):
            post('Frame', (x, y, 0.036), (x, y, 0.25), 0.005, M['truss'], 4)
    for y in (-0.3, -0.125):
        post('FrameX', (-0.225, y, 0.25), (0.09, y, 0.25), 0.005, M['truss'], 4)
        post('FrameD', (-0.225, y, 0.04), (0.09, y, 0.25), 0.0025, M['truss'], 4)
    blk('Control', 0.1, 0.09, 0.09, x=-0.33, y=-0.24, z=0.02, m=M['white'], bevel=0.006)
    window((-0.33, -0.2855, 0.075), (0, -1, 0), 0.05, 0.026)
    door((-0.3805, -0.24, 0.02), (-1, 0, 0), 0.045, 0.065)
    vtank('Column', 0.038, 0.5, 0.155, -0.2, 0.02, ladder_at=-math.pi / 2)
    for z in (0.22, 0.38):
        vcyl('Platform', 0.062, 0.005, 0.155, -0.2, z, 16, m=M['grating'])
        rail([(0.155 + 0.06 * math.cos(k / 8 * math.tau), -0.2 + 0.06 * math.sin(k / 8 * math.tau), z + 0.005) for k in range(8)], 0.022, closed=True)
    pipe([(0.155, -0.2, 0.545), (0.155, -0.2, 0.57), (0.215, -0.2, 0.57), (0.215, -0.2, 0.06), (0.22, -0.02, 0.06), (0.22, 0.05, 0.1)], 0.008)
    pipe([(0.0, -0.12, 0.07), (-0.1, -0.05, 0.07), (-0.23, -0.05, 0.07), (-0.23, 0.08, 0.09)], 0.009, M['decal'])
    valve((-0.16, -0.05, 0.07))
    # Flare stack with stays.
    post('Flare', (0.39, -0.3, 0.02), (0.39, -0.3, 0.7), 0.008, M['steel'], 8)
    vcyl('FlareTip', 0.014, 0.03, 0.39, -0.3, 0.7, 10, r2=0.018, m=M['seam'])
    lamp_box('Flame', 0.39, -0.3, 0.735, M['warm'], 0.016)
    for k in range(3):
        a = k / 3 * math.tau + 0.5
        post('Guy', (0.39 + 0.055 * math.cos(a), -0.3 + 0.055 * math.sin(a), 0.02), (0.39, -0.3, 0.5), 0.0014, M['steel'], 3)
    pump(0.3, -0.16, 0.02, math.pi / 2)
    pump(0.0, -0.33, 0.02)


def b_mine():
    # Open pit cut in benches, haul ramp, rock piles; headframe over the shaft; crusher and furnace.
    n = 40
    prof = [(0.44, 0.0), (0.40, 0.030), (0.355, 0.026), (0.325, -0.018), (0.262, -0.022), (0.235, -0.058), (0.165, -0.062), (0.14, -0.094), (0.0, -0.098)]
    ph = [R.random() * 6 for _ in range(3)]
    bm = bmesh.new()
    rows = []
    for q, z in prof[:-1]:
        rows.append([bm.verts.new(((q * (1 + 0.05 * math.sin(3 * a + ph[0]) + 0.03 * math.sin(8 * a + ph[1] + q * 9))) * math.cos(a), (q * (1 + 0.05 * math.sin(3 * a + ph[0]) + 0.03 * math.sin(9 * a + ph[2] + q * 7))) * math.sin(a), z + 0.112 if z > -1 else z)) for a in (i / n * math.tau for i in range(n))])
    c = bm.verts.new((0, 0, prof[-1][1] + 0.112))
    for a, b in zip(rows, rows[1:]):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    for i in range(n):
        bm.faces.new((rows[-1][i], rows[-1][(i + 1) % n], c))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = mesh_obj('Pit', bm)
    o.location = (0.03, -0.05, 0)
    link(o, M['regolith'], smooth_angle=28)
    # Spoil bank that carries the pit's rim down to grade.
    berm_ring('Bank', 0.425, 0.50, 0.118, seg=48, rough=0.05).location = (0.0, -0.0, 0)
    rocks(26, 0.05, 0.24, 0.016)
    rocks(24, 0.44, 0.5, 0.016)
    # A digger and a hauler down in the pit.
    with placed((0.0, -0.06, 0.05), 0.7):
        for s in (-1, 1):
            blk('Track', 0.07, 0.016, 0.018, y=s * 0.024, m=M['seam'], bevel=0.005)
        blk('House', 0.05, 0.046, 0.026, z=0.02, m=M['yellow'], bevel=0.004)
        blk('CabG', 0.018, 0.02, 0.024, x=0.012, y=-0.012, z=0.044, m=M['dark'], bevel=0.003)
        post('Boom', (0.02, 0.008, 0.035), (0.062, 0.008, 0.075), 0.005, M['yellow'], 5)
        post('Stick', (0.062, 0.008, 0.075), (0.09, 0.008, 0.03), 0.004, M['yellow'], 5)
        blk('Bucket', 0.018, 0.024, 0.016, x=0.088, y=0.008, z=0.014, m=M['dark'], bevel=0.003)
    lattice_tower('Head', 0.13, 0.56, x=0.36, y=0.36, bays=7, r=0.005)
    blk('HeadTop', 0.11, 0.11, 0.045, x=0.36, y=0.36, z=0.56, m=M['white'], bevel=0.005)
    for s in (-1, 1):
        hcyl('Sheave', 0.035, 0.008, x=0.36, y=0.36 + s * 0.02, z=0.635, axis='Y', m=M['steel'], sides=20)
        post('Rope', (0.36, 0.36 + s * 0.02, 0.665), (0.12, 0.40 + s * 0.02, 0.12), 0.0014, M['dark'], 3)
    beacon(0.36, 0.40, 0.605, 0.01)
    blk('Winch', 0.09, 0.08, 0.07, x=0.1, y=0.41, m=M['grey'], bevel=0.005)
    # Crusher house fed by a covered conveyor.
    blk('Crusher', 0.22, 0.17, 0.2, x=-0.34, y=0.36, m=M['grey'], bevel=0.007)
    roof_rail(-0.44, -0.24, 0.285, 0.435, 0.2)
    hvac(-0.38, 0.37, 0.2, 0.08, 0.07, 0.035)
    louvre((-0.36, 0.274, 0.13), (0, -1, 0), 0.09, 0.07, 6)
    door((-0.27, 0.2745, 0.0), (0, -1, 0), 0.045, 0.065)
    for s in (-1, 1):
        post('ConvRail', (-0.24, 0.36 + s * 0.016, 0.17), (0.30, 0.36 + s * 0.016, 0.42), 0.004, M['decal'], 4)
    o = strut('Belt', (-0.24, 0.36, 0.172), (0.30, 0.36, 0.422), 0.013, 4)
    link(o, M['seam'])
    for k in range(1, 5):
        x = -0.24 + 0.54 * k / 5
        for s in (-1, 1):
            post('ConvLeg', (x, 0.36 + s * 0.03, 0.05), (x, 0.36 + s * 0.012, 0.17 + 0.25 * k / 5), 0.003, M['truss'], 4)
    # Smelter: hooped furnace, glowing tap hole, stack.
    vtank('Furnace', 0.08, 0.26, -0.37, -0.35, 0, M['seam'])
    vcyl('Stack', 0.02, 0.34, -0.37, -0.35, 0.25, 12, m=M['steel'])
    vcyl('StackCap', 0.027, 0.012, -0.37, -0.35, 0.585, 12, m=M['dark'])
    lamp_box('Melt', -0.37, -0.432, 0.07, M['warm'], 0.026)
    blk('Launder', 0.03, 0.05, 0.01, x=-0.37, y=-0.455, z=0.035, m=M['dark'])


def b_chem():
    slab('Slab', 0.94, 0.76)
    blk('Plant', 0.36, 0.26, 0.2, x=-0.2, y=-0.16, z=0.02, m=M['white'], bevel=0.007)
    blk('Plinth', 0.37, 0.27, 0.03, x=-0.2, y=-0.16, z=0.02, m=M['dark'], bevel=0.003)
    blk('Parapet', 0.37, 0.27, 0.008, x=-0.2, y=-0.16, z=0.218, m=M['grey'], bevel=0.002)
    roof_rail(-0.375, -0.025, -0.285, -0.035, 0.226)
    hvac(-0.28, -0.13, 0.226, 0.13, 0.09, 0.045, fans=2)
    vent(-0.1, -0.1, 0.226, 0.06, 0.014)
    vent(-0.1, -0.2, 0.226, 0.06, 0.014)
    door((-0.3, -0.2905, 0.02), (0, -1, 0), 0.052, 0.075)
    for k in range(3):
        window((-0.2 + k * 0.07, -0.2905, 0.16), (0, -1, 0), 0.05, 0.028)
    louvre((-0.08, -0.291, 0.08), (0, -1, 0), 0.07, 0.05, 5)
    # Distillation columns with platforms, tied into a pipe rack.
    for k, h in enumerate((0.58, 0.47, 0.38)):
        x, r = 0.1 + k * 0.125, 0.045 - k * 0.005
        vtank(f'Column{k}', r, h, x, -0.17, 0.02, ladder_at=-math.pi / 2, band=M['decal'])
        for z in (0.17, 0.31, 0.45):
            if z < h - 0.05:
                vcyl('Tray', r + 0.024, 0.005, x, -0.17, z, 16, m=M['grating'])
                rail([(x + (r + 0.022) * math.cos(j / 8 * math.tau), -0.17 + (r + 0.022) * math.sin(j / 8 * math.tau), z + 0.005) for j in range(8)], 0.02, closed=True)
        pipe([(x, -0.17, h + 0.03), (x, -0.17, h + 0.055), (x, -0.075, h + 0.055), (x, -0.075, 0.2), (x, 0.03, 0.2)], 0.007, (M['steel'], M['decal'], M['steel'])[k])
    # Rack: two decks of pipe on portal frames.
    for k in range(6):
        x = -0.42 + k * 0.168
        for y in (0.015, 0.095):
            post('RackPost', (x, y, 0.02), (x, y, 0.235), 0.005, M['truss'], 4)
        for z in (0.17, 0.23):
            post('RackX', (x, 0.01, z), (x, 0.1, z), 0.005, M['truss'], 4)
    for j, (y, mm) in enumerate(((0.025, 'steel'), (0.045, 'decal'), (0.065, 'steel'), (0.085, 'pumpBlue'))):
        for z in (0.182, 0.242):
            hcyl('Line', 0.0065, 0.86, x=0.0, y=y, z=z, m=M[mm if z < 0.2 else 'steel'], sides=8)
    # Bullet tanks with their transfer pumps.
    for k in range(3):
        htank(f'Tank{k}', 0.052, 0.24, -0.34 + k * 0.14, 0.235, 0.09, 'Y', band=(M['decal'], M['pumpBlue'], M['yellow'])[k])
        pipe([(-0.34 + k * 0.14, 0.12, 0.09), (-0.34 + k * 0.14, 0.06, 0.09), (-0.34 + k * 0.14, 0.06, 0.18)], 0.006)
    pump(0.12, 0.2, 0.02, math.pi / 2)
    pump(0.2, 0.2, 0.02, math.pi / 2)
    vtank('Buffer', 0.06, 0.16, 0.35, 0.24, 0.02, legs=4, band=M['red2'])
    crate(0.36, 0.06, 0.02, m=M['pumpBlue'])


def b_fab():
    slab('Slab', 0.97, 0.94)
    y0 = 0.07
    blk('Hall', 0.76, 0.5, 0.24, y=y0, z=0.02, m=M['white'], bevel=0.007)
    blk('Plinth', 0.77, 0.51, 0.035, y=y0, z=0.02, m=M['dark'], bevel=0.003)
    for k in range(5):
        blk('Pilaster', 0.014, 0.515, 0.22, x=-0.37 + k * 0.185, y=y0, z=0.03, m=M['grey'], bevel=0.002)
    # Saw-tooth roof with glazed north lights.
    for k in range(4):
        x = -0.285 + k * 0.19
        bm = bmesh.new()
        w, hh = 0.093, 0.075
        v = [bm.verts.new((x + dx, y0 + s * 0.246, 0.26 + z)) for s in (-1, 1) for dx, z in ((-w, 0), (w, 0), (-w, hh))]
        for f in ((0, 2, 1), (3, 4, 5), (0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5)):
            bm.faces.new([v[i] for i in f])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        link(mesh_obj('Saw', bm), M['grey'])
        for j in range(6):
            link(box('NLight', (0.004, 0.066, 0.05), (x - w - 0.001, y0 - 0.2 + j * 0.08, 0.297)), M['warmGlass'])
        for j in range(5):
            o = box('RoofRib', (0.2, 0.006, 0.006), (x, y0 - 0.2 + j * 0.1, 0.300), (0, math.atan2(hh, 2 * w), 0))
            link(o, M['dark'])
        vent(x + 0.02, y0 + 0.16, 0.285, 0.05, 0.011)
    shutter((0, y0 - 0.2515, 0.022), (0, -1, 0), 0.26, 0.17, lit=True)
    door((-0.27, y0 - 0.2515, 0.022), (0, -1, 0), 0.052, 0.075)
    for x in (0.23, 0.31):
        window((x, y0 - 0.2515, 0.14), (0, -1, 0), 0.06, 0.035)
    blk('Stripe', 0.765, 0.505, 0.012, y=y0, z=0.226, m=M['decal'])
    hvac(0.41, y0 + 0.1, 0.02, 0.06, 0.16, 0.07)
    # Gantry crane over the laydown yard, on rails, with a load on the hook.
    for s in (-1, 1):
        blk('Rail', 0.012, 0.2, 0.006, x=s * 0.36, y=-0.35, z=0.02, m=M['steel'])
        for dy in (-0.045, 0.045):
            post('GantryLeg', (s * 0.36, -0.37 + dy, 0.03), (s * 0.35, -0.37 + dy * 0.4, 0.2), 0.006, M['yellow'], 4)
            hcyl('GWheel', 0.009, 0.01, x=s * 0.36, y=-0.37 + dy, z=0.032, m=M['dark'], sides=10)
        blk('Sill', 0.014, 0.12, 0.012, x=s * 0.36, y=-0.37, z=0.04, m=M['yellow'])
    for dy in (-0.014, 0.014):
        blk('Girder', 0.76, 0.012, 0.024, y=-0.37 + dy, z=0.2, m=M['yellow'], bevel=0.002)
    blk('Trolley', 0.05, 0.05, 0.02, x=0.08, y=-0.37, z=0.224, m=M['dark'], bevel=0.003)
    for s in (-1, 1):
        post('Rope', (0.08 + s * 0.008, -0.37, 0.2), (0.08, -0.37, 0.12), 0.0012, M['dark'], 3)
    crate(0.08, -0.37, 0.07, 0.09, 0.05, 0.045)
    crate(-0.2, -0.38, 0.02, 0.09, 0.05, 0.045, M['white'])
    crate(-0.2, -0.38, 0.065, 0.09, 0.05, 0.045, M['pumpBlue'], rz=0.05)
    for k in range(5):
        hcyl('Stock', 0.007, 0.15, x=0.25, y=-0.40 + k * 0.016, z=0.029, m=M['steel'], sides=8)


def b_pad():
    # Sintered landing pad cast in wedges, with scorch, touchdown marks, lamps and a blast bank.
    link(lathe('Base', [(0.0, 0.0), (0.47, 0.0), (0.455, 0.018), (0.0, 0.018)], 48), M['seam'])
    for ri, (r0, r1, n) in enumerate(((0.03, 0.17, 8), (0.175, 0.315, 16), (0.32, 0.45, 24))):
        for i in range(n):
            a0, a1 = i / n * math.tau + 0.008 / r1, (i + 1) / n * math.tau - 0.008 / r1
            bm = bmesh.new()
            top = 0.0245 + 0.0008 * R.random()
            q = []
            for z in (0.01, top):
                q.append([bm.verts.new((r * math.cos(a), r * math.sin(a), z)) for r, a in ((r0, a0), (r1, a0), (r1, (a0 + a1) / 2), (r1, a1), (r0, a1))])
            bm.faces.new(q[1])
            for k in range(5):
                bm.faces.new((q[0][k], q[0][(k + 1) % 5], q[1][(k + 1) % 5], q[1][k]))
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            link(mesh_obj('Wedge', bm), M['seam'] if ri == 0 and i % 3 else M['slab'], smooth_angle=20)
    for r, w, m in ((0.385, 0.012, 'decal'), (0.24, 0.006, 'white')):
        link(lathe('Ring', [(r, 0.0262), (r + w, 0.0262), (r + w, 0.0268), (r, 0.0268)], 48, cap_top=False, cap_bottom=False), M[m])
    for s in (-1, 1):
        blk('Mark', 0.022, 0.16, 0.0015, x=s * 0.065, z=0.0255, m=M['white'])
    blk('MarkBar', 0.11, 0.022, 0.0015, z=0.0255, m=M['white'])
    for k in range(4):
        a = k / 4 * math.tau + math.pi / 4
        o = blk('Tick', 0.07, 0.014, 0.0015, 0.33 * math.cos(a), 0.33 * math.sin(a), 0.0255, m=M['decal'], rz=a)
    for i in range(16):
        a = i / 16 * math.tau
        x, y = 0.435 * math.cos(a), 0.435 * math.sin(a)
        vcyl('LampBase', 0.011, 0.012, x, y, 0.024, 8, m=M['dark'])
        lamp_box('Edge', x, y, 0.040, M['cool'], 0.011)
    berm_ring('Blast', 0.462, 0.5, 0.055, seg=60, rough=0.07, gap=(-math.pi / 2, 0.16))
    # Service gear by the way out: hose reel, fire bottle, propellant stub, windsock-less mast.
    with placed((0.0, -0.475, 0.0)):
        blk('Ramp', 0.12, 0.05, 0.014, m=M['slab'], bevel=0.003)
        for s in (-1, 1):
            blk('Gate', 0.012, 0.012, 0.06, x=s * 0.07, m=M['yellow'])
            lamp_box('GateLamp', s * 0.07, 0, 0.066, M['warm'], 0.010)


def b_commtower():
    slab('Slab', 0.72, 0.72)
    lattice_tower('Tower', 0.18, 0.9, z=0.02, bays=10, r=0.006, taper=0.62)
    # Platforms, three sector dishes at different heights, whips and beacon.
    for z, w in ((0.42, 0.17), (0.70, 0.12)):
        blk('Plat', w, w, 0.006, z=z, m=M['grating'])
        roof_rail(-w / 2, w / 2, -w / 2, w / 2, z + 0.006)
    dish_antenna((0.0, -0.10, 0.74), 0.105, 1.15)
    dish_antenna((0.085, 0.055, 0.5), 0.06, 1.35, az=2.0)
    dish_antenna((-0.09, 0.03, 0.47), 0.05, 1.45, az=-1.8)
    for k in range(6):
        a = k / 6 * math.tau
        with on((0.038 * math.cos(a), 0.038 * math.sin(a), 0.86), (math.cos(a), math.sin(a), 0)):
            link(box('Sector', (0.014, 0.008, 0.07), (0, -0.012, 0)), M['white'], bevel=0.002)
    post('Whip', (0, 0, 0.92), (0, 0, 1.13), 0.0035, M['steel'], 6)
    beacon(0, 0, 1.13, 0.013)
    for k in range(4):
        a = k / 4 * math.tau + math.pi / 4
        post('Guy', (0.44 * math.cos(a), 0.44 * math.sin(a), 0.0), (0.03 * math.cos(a), 0.03 * math.sin(a), 0.8), 0.0014, M['steel'], 3)
        blk('Anchor', 0.05, 0.05, 0.025, 0.44 * math.cos(a), 0.44 * math.sin(a), m=M['slab'], bevel=0.004, rz=a)
    blk('Hut', 0.17, 0.12, 0.1, x=0.2, y=-0.22, z=0.02, m=M['white'], bevel=0.006)
    door((0.15, -0.2805, 0.02), (0, -1, 0), 0.045, 0.068)
    window((0.23, -0.2805, 0.08), (0, -1, 0), 0.05, 0.026, M['cool'])
    hvac(0.21, -0.215, 0.12, 0.09, 0.07, 0.035)
    cable_tray((0.11, -0.2), (0.06, -0.08), 0.032)
    crate(-0.24, -0.22, 0.02, rz=0.4)


def b_gestation():
    slab('Slab', 0.86, 0.86)
    link(lathe('Base', [(0.325, 0.02), (0.33, 0.035), (0.33, 0.085), (0.315, 0.10), (0.0, 0.10)], 40), M['white'], smooth_angle=30)
    link(lathe('BaseBand', [(0.3315, 0.062), (0.3315, 0.074)], 40, cap_top=False, cap_bottom=False), M['decal'])
    dome('Dome', 0.3, z=0.10, m=M['warmGlass'], squash=0.8, seg=40)
    # Geodesic-style frame: meridians and hoops over the glazing.
    n = 12
    pt = lambda a, e: (0.304 * math.cos(e) * math.cos(a), 0.304 * math.cos(e) * math.sin(a), 0.10 + 0.243 * math.sin(e))
    es = [0.02, 0.36, 0.72, 1.08, 1.36]
    for i in range(n):
        for k in range(len(es) - 1):
            a = (i + 0.5 * (k % 2)) / n * math.tau
            for s in (-0.5, 0.5):
                post('Rib', pt(a, es[k]), pt(a + s / n * math.tau, es[k + 1]), 0.0055 if k < 3 else 0.004, M['white'], 5)
        for k in range(1, len(es)):
            a = (i + 0.5 * (k % 2)) / n * math.tau
            post('Hoop', pt(a, es[k]), pt(a + math.tau / n, es[k]), 0.005, M['white'], 5)
    vcyl('Crown', 0.07, 0.02, z=0.335, sides=20, m=M['white'], bevel=0.004)
    hvac(0, 0, 0.355, 0.08, 0.06, 0.03)
    # Airlock, and the nursery's plant: warm water, nutrient bottles, backup power.
    hcyl('Lock', 0.07, 0.16, y=-0.39, z=0.10, axis='Y', m=M['white'], sides=24)
    for y in (-0.34, -0.40, -0.462):
        hcyl('LockRing', 0.075, 0.010, y=y, z=0.10, axis='Y', m=M['grey'], sides=24)
    door((0, -0.4705, 0.06), (0, -1, 0), 0.054, 0.076)
    for k in range(8):
        p, o = out_at(k / 8 * math.tau + math.pi / 8, 0.3305, 0.047)
        window(p, o, 0.05, 0.018, M['warm'])
    bag_ring(0.37, 2, gap=(-math.pi / 2, 0.28))
    for k in range(4):
        vtank(f'Med{k}', 0.022, 0.11, 0.33 + (k % 2) * 0.052, 0.33 + (k // 2) * 0.052, 0.02, band=M['pumpBlue'] if k % 2 else M['decal'])
    hvac(-0.36, 0.36, 0.02, 0.1, 0.08, 0.06)
    crate(-0.36, -0.36, 0.02, m=M['white'], rz=0.7)


def b_pfc():
    slab('Slab', 0.9, 0.74)
    blk('Plant', 0.62, 0.28, 0.27, y=0.14, z=0.02, m=M['white'], bevel=0.007)
    blk('Plinth', 0.63, 0.29, 0.035, y=0.14, z=0.02, m=M['dark'], bevel=0.003)
    for k in range(5):
        blk('Pilaster', 0.014, 0.295, 0.25, x=-0.3 + k * 0.15, y=0.14, z=0.03, m=M['grey'], bevel=0.002)
    blk('Parapet', 0.63, 0.29, 0.010, y=0.14, z=0.286, m=M['grey'], bevel=0.002)
    roof_rail(-0.3, 0.3, 0.005, 0.275, 0.296)
    for x in (-0.2, 0.0, 0.2):
        hvac(x, 0.17, 0.296, 0.13, 0.09, 0.045, fans=2)
    # Three tall stacks with strakes, sampling platforms and warning bands.
    for k in range(3):
        x = -0.2 + k * 0.2
        link(lathe(f'Stack{k}', [(0.078, 0.02), (0.07, 0.12), (0.056, 1.2), (0.046, 1.2), (0.046, 1.12)], 24, cap_top=False), M['white'], smooth_angle=30).location = (x, -0.15, 0)
        vcyl('Skirt', 0.09, 0.04, x, -0.15, 0.02, 24, m=M['dark'], bevel=0.004)
        for z in (0.98, 1.08):
            r = 0.072 - 0.0125 * z + 0.002
            vcyl('Band', r, 0.045, x, -0.15, z, 24, m=M['red2'])
        for z in (0.45, 0.82):
            vcyl('Plat', 0.095, 0.006, x, -0.15, z, 20, m=M['grating'])
            rail([(x + 0.092 * math.cos(j / 10 * math.tau), -0.15 + 0.092 * math.sin(j / 10 * math.tau), z + 0.006) for j in range(10)], 0.026, closed=True)
        ladder((x, -0.225, 0.06), (x, -0.213, 0.82), (0, -1, 0))
        beacon(x + 0.05, -0.15, 1.2, 0.009)
        pipe([(x, 0.0, 0.16), (x, -0.09, 0.16)], 0.024, M['steel'])
    door((-0.25, -0.0015, 0.02), (0, -1, 0), 0.052, 0.076)
    htank('Fluor', 0.045, 0.2, 0.39, 0.16, 0.085, 'Y', band=M['yellow'])
    vtank('Feed', 0.05, 0.2, -0.39, 0.2, 0.02, band=M['yellow'], legs=4)
    pump(-0.38, 0.05, 0.02, math.pi / 2)


def b_deepdrill():
    slab('Slab', 0.9, 0.9)
    lattice_tower('Derrick', 0.28, 0.9, z=0.1, bays=9, r=0.007, taper=0.72)
    # Substructure and drill floor, with a wind wall, rotary table, drawworks and doghouse.
    for x in (-0.17, 0.17):
        for y in (-0.17, 0.17):
            blk('Sub', 0.03, 0.03, 0.08, x, y, 0.02, m=M['decal'], bevel=0.003)
        for s in (-1, 1):
            post('SubX', (x, -0.17 * s, 0.025), (x, 0.17 * s, 0.095), 0.004, M['decal'], 4)
    blk('Floor', 0.4, 0.4, 0.014, z=0.096, m=M['grating'], bevel=0.003)
    rail([(-0.2, -0.2, 0.11), (0.2, -0.2, 0.11), (0.2, 0.2, 0.11), (-0.2, 0.2, 0.11)], closed=True)
    vcyl('Rotary', 0.035, 0.014, z=0.11, sides=18, m=M['dark'], bevel=0.003)
    blk('Drawworks', 0.12, 0.06, 0.05, y=0.13, z=0.11, m=M['pumpBlue'], bevel=0.005)
    hcyl('DrumW', 0.026, 0.09, y=0.13, z=0.165, m=M['steel'], sides=16)
    blk('Crown', 0.1, 0.1, 0.03, z=1.0, m=M['yellow'], bevel=0.004)
    for k in (-1, 0, 1):
        hcyl('CrownSheave', 0.022, 0.008, x=k * 0.02, z=1.045, m=M['steel'], sides=16)
        post('Line', (k * 0.02, 0, 1.03), (k * 0.01, 0, 0.62), 0.0014, M['dark'], 3)
    blk('Block', 0.045, 0.035, 0.05, z=0.57, m=M['yellow'], bevel=0.006)
    vcyl('TopDrive', 0.024, 0.08, z=0.48, sides=14, m=M['decal'], bevel=0.003)
    post('Kelly', (0, 0, 0.1), (0, 0, 0.5), 0.008, M['steel'], 8)
    blk('Monkey', 0.12, 0.05, 0.005, y=-0.1, z=0.66, m=M['grating'])
    rail([(-0.06, -0.125, 0.665), (0.06, -0.125, 0.665)], 0.026)
    beacon(0, 0.03, 1.03, 0.012)
    # Pipe rack and catwalk, mud tanks with agitators, pumps, power skid.
    for j in range(2):
        for k in range(7 - j):
            hcyl('Pipe', 0.0085, 0.3, x=0.02, y=-0.31 - k * 0.018 - j * 0.009, z=0.034 + j * 0.0155, m=M['steel'], sides=8)
    for x in (-0.1, 0.14):
        blk('Rack', 0.012, 0.15, 0.007, x=x, y=-0.365, z=0.02, m=M['dark'])
    for k in range(2):
        y = 0.27 + k * 0.105
        blk('MudTank', 0.26, 0.09, 0.07, x=-0.26, y=y, z=0.02, m=M['grey'], bevel=0.003)
        blk('Mud', 0.24, 0.07, 0.002, x=-0.26, y=y, z=0.0885, m=M['soil'])
        for x in (-0.33, -0.19):
            vcyl('Agit', 0.012, 0.025, x, y, 0.09, 10, m=M['pumpBlue'])
    pump(-0.06, 0.33, 0.02, math.pi / 2, 1.2)
    pump(0.0, 0.33, 0.02, math.pi / 2, 1.2)
    pipe([(0.0, 0.3, 0.09), (0.0, 0.24, 0.09), (0.17, 0.24, 0.09), (0.17, 0.12, 0.3), (0.05, 0.06, 0.5), (0.0, 0.03, 0.54)], 0.007, M['dark'])
    blk('Doghouse', 0.15, 0.12, 0.1, x=0.32, y=0.32, z=0.02, m=M['white'], bevel=0.006)
    window((0.32, 0.2595, 0.085), (0, -1, 0), 0.07, 0.03)
    door((0.2445, 0.32, 0.02), (-1, 0, 0), 0.045, 0.068)
    hvac(0.32, 0.33, 0.12, 0.08, 0.07, 0.03)
    blk('Gen', 0.12, 0.2, 0.08, x=0.35, y=0.05, z=0.02, m=M['yellow'], bevel=0.005)
    louvre((0.2895, 0.05, 0.06), (-1, 0, 0), 0.14, 0.05, 5)
    vent(0.35, 0.1, 0.1, 0.05, 0.012)
    crate(-0.36, 0.0, 0.02, rz=1.57)
    crate(-0.36, -0.12, 0.02, m=M['pumpBlue'], rz=1.5)


def b_depot():
    slab('Slab', 0.96, 0.94)
    blk('Warehouse', 0.52, 0.34, 0.2, x=-0.19, y=0.24, z=0.02, m=M['white'], bevel=0.006)
    blk('Plinth', 0.53, 0.35, 0.03, x=-0.19, y=0.24, z=0.02, m=M['dark'], bevel=0.003)
    # Curved roof with ribs.
    seg = 12
    for m, dr, x0, x1 in [(M['grey'], 0.0, -0.455, 0.075)] + [(M['dark'], 0.004, x, x + 0.008) for x in (-0.45, -0.32, -0.194, -0.068, 0.062)]:
        bm = bmesh.new()
        rows = []
        for x in (x0, x1):
            rows.append([bm.verts.new((x, 0.24 + (0.178 + dr) * math.cos(math.pi * i / seg), 0.218 + (0.05 + dr) * math.sin(math.pi * i / seg))) for i in range(seg + 1)])
        for i in range(seg):
            bm.faces.new((rows[0][i], rows[1][i], rows[1][i + 1], rows[0][i + 1]))
        for r in rows:
            bm.faces.new(r)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        link(mesh_obj('Roof', bm), m, smooth_angle=30)
    for k in range(3):
        shutter((-0.35 + k * 0.16, 0.0685, 0.022), (0, -1, 0), 0.105, 0.115, lit=k == 1)
        blk('Dock', 0.12, 0.05, 0.02, x=-0.35 + k * 0.16, y=0.04, z=0.02, m=M['slab'], bevel=0.003)
    # Container yard, two high, under a mobile gantry; a flatbed being loaded.
    cols = ['decal', 'white', 'pumpBlue', 'yellow', 'grey', 'red2']
    for i in range(3):
        for j in range(4):
            for z in range(1 + ((i * 7 + j * 3) % 3 > 0)):
                crate(0.2 + i * 0.1, 0.12 + j * 0.085, 0.02 + z * 0.047, 0.092, 0.05, 0.045, M[cols[(i + j * 2 + z) % 6]])
    link(lathe('Pad', [(0.0, 0.02), (0.17, 0.02), (0.165, 0.032), (0.0, 0.032)], 32), M['slab']).location = (0.28, -0.24, 0)
    link(lathe('PadRing', [(0.125, 0.0325), (0.135, 0.0325), (0.135, 0.0332), (0.125, 0.0332)], 32, cap_top=False, cap_bottom=False), M['yellow']).location = (0.28, -0.24, 0)
    for k in range(8):
        a = k / 8 * math.tau
        lamp_box('PadLamp', 0.28 + 0.155 * math.cos(a), -0.24 + 0.155 * math.sin(a), 0.037, M['cool'], 0.009)
    with placed((-0.2, -0.16, 0.02), 0.12):
        blk('Bed', 0.17, 0.055, 0.010, z=0.024, m=M['dark'], bevel=0.002)
        for x in (-0.06, -0.02, 0.05, 0.09):
            for s in (-1, 1):
                hcyl('Wheel', 0.014, 0.012, x=x, y=s * 0.027, z=0.014, axis='Y', m=M['seam'], sides=12, bevel=0.002)
        blk('Cab', 0.035, 0.055, 0.038, x=0.105, z=0.02, m=M['white'], bevel=0.005)
        window((0.1235, 0, 0.044), (1, 0, 0), 0.036, 0.014, M['cool'])
        crate(-0.02, 0, 0.034, 0.1, 0.05, 0.045)
    for x, y in ((-0.43, -0.4), (0.05, -0.42)):
        post('Mast', (x, y, 0.02), (x, y, 0.36), 0.005, M['truss'], 6)
        blk('MastBar', 0.05, 0.012, 0.010, x=x, y=y, z=0.36, m=M['dark'])
        for s in (-1, 1):
            lamp_box('MastLamp', x + s * 0.016, y, 0.358, M['cool'], 0.012)
    crate(-0.36, -0.33, 0.02, m=M['grey'], rz=0.2)


def b_lab():
    slab('Slab', 0.92, 0.84)
    module_h('Module', 0.145, 0.44, -0.12, 0.12, 0.185, rings=4)
    for s in (-1, 1):
        with placed((-0.12 + s * 0.15, 0.12, 0.02)):
            blk('Saddle', 0.035, 0.24, 0.05, m=M['dark'], bevel=0.003)
    for k in range(4):
        for s in (-1, 1):
            window((-0.285 + k * 0.11, 0.12 + s * 0.1455, 0.2), (0, s, 0), 0.055, 0.03, M['cool'])
    blk('Walk', 0.4, 0.04, 0.005, x=-0.12, y=0.12, z=0.335, m=M['grating'])
    roof_rail(-0.32, 0.08, 0.1, 0.14, 0.34)
    # Cross-module with the airlock.
    hcyl('Cross', 0.09, 0.2, x=-0.12, y=-0.08, z=0.13, axis='Y', m=M['white'], sides=24)
    for y in (-0.05, -0.12, -0.176):
        hcyl('CrossRing', 0.095, 0.010, x=-0.12, y=y, z=0.13, axis='Y', m=M['grey'], sides=24)
    door((-0.12, -0.1815, 0.075), (0, -1, 0), 0.056, 0.082, steps=2)
    # Observatory: slit dome on a drum with the telescope showing.
    vcyl('Drum', 0.115, 0.09, 0.28, -0.2, 0.02, 28, m=M['white'], bevel=0.004)
    dome('Obs', 0.113, 0.28, -0.2, 0.112, M['radiator'], seg=32)
    link(lathe('ObsRing', [(0.114, -0.006), (0.121, -0.005), (0.121, 0.005), (0.114, 0.006)], 28, cap_top=False, cap_bottom=False), M['grey']).location = (0.28, -0.2, 0.112)
    with placed((0.28, -0.2, 0.112), -0.5):
        for k in range(7):
            e = 0.25 + k * 0.17
            o = box('Slit', (0.034, 0.006, 0.022), (0, -0.1145 * math.cos(e), 0.1145 * math.sin(e)), (-e, 0, 0))
            link(o, M['seam'])
        o = cyl('Scope', 0.012, 0.06, 12, loc=(0, -0.095, 0.095), rot=(math.pi / 4, 0, 0))
        link(o, M['foil'])
    # Instrument yard: met mast, seismometer vault, sample racks, antenna field.
    lattice_tower('Met', 0.03, 0.46, 0.32, 0.3, 0.02, bays=8, r=0.0025, taper=0.2, climb=False)
    for k in range(3):
        a = k / 3 * math.tau
        post('Cup', (0.32, 0.3, 0.49), (0.32 + 0.025 * math.cos(a), 0.3 + 0.025 * math.sin(a), 0.49), 0.0015, M['steel'], 4)
        link(sphere('CupB', 0.007, (0.32 + 0.027 * math.cos(a), 0.3 + 0.027 * math.sin(a), 0.49), 8, 5), M['dark'])
    blk('MetBox', 0.04, 0.03, 0.04, x=0.32, y=0.275, z=0.26, m=M['foil'], bevel=0.003)
    for k in range(4):
        vcyl('Core', 0.008, 0.045, 0.16 + k * 0.024, 0.34, 0.03, 10, m=M['decal'] if k % 2 else M['steel'])
    blk('CoreRack', 0.11, 0.035, 0.012, x=0.196, y=0.34, z=0.02, m=M['dark'])
    dish_antenna((0.2, 0.12, 0.13), 0.06, 0.8)
    post('DishPost', (0.2, 0.12, 0.02), (0.2, 0.12, 0.13), 0.008, M['grey'], 8)
    hvac(-0.38, 0.12, 0.02, 0.05, 0.14, 0.07)
    crate(-0.33, -0.28, 0.02, m=M['white'], rz=0.3)
    vtank('N2', 0.024, 0.13, -0.38, -0.08, 0.02, band=M['pumpBlue'])


def b_robotworks():
    slab('Slab', 0.97, 0.94)
    blk('Hall', 0.72, 0.42, 0.22, y=0.2, z=0.02, m=M['white'], bevel=0.007)
    blk('Plinth', 0.73, 0.43, 0.035, y=0.2, z=0.02, m=M['dark'], bevel=0.003)
    for k in range(6):
        blk('Pilaster', 0.012, 0.432, 0.2, x=-0.35 + k * 0.14, y=0.2, z=0.03, m=M['grey'], bevel=0.002)
    blk('Parapet', 0.73, 0.43, 0.010, y=0.2, z=0.236, m=M['grey'], bevel=0.002)
    for y in (0.13, 0.27):
        for k in range(6):
            blk('Skylight', 0.085, 0.05, 0.012, x=-0.28 + k * 0.112, y=y, z=0.246, m=M['grey'], bevel=0.002)
            blk('SkyPane', 0.073, 0.038, 0.003, x=-0.28 + k * 0.112, y=y, z=0.2575, m=M['cool'])
    roof_rail(-0.355, 0.355, 0.0, 0.4, 0.246)
    hvac(-0.2, 0.36, 0.246, 0.14, 0.07, 0.04, fans=2)
    hvac(0.2, 0.36, 0.246, 0.14, 0.07, 0.04, fans=2)
    shutter((0.0, -0.0115, 0.022), (0, -1, 0), 0.24, 0.16, lit=True)
    door((-0.24, -0.0115, 0.022), (0, -1, 0), 0.052, 0.075)
    for x in (0.19, 0.28):
        window((x, -0.0115, 0.13), (0, -1, 0), 0.06, 0.035, M['cool'])

    def rover(x, y, rz, m):
        with placed((x, y, 0.02), rz):
            for s in (-1, 1):
                for u in (-0.036, 0, 0.036):
                    hcyl('W', 0.015, 0.012, x=u, y=s * 0.034, z=0.015, axis='Y', m=M['seam'], sides=12, bevel=0.002)
                    hcyl('Hub', 0.006, 0.014, x=u, y=s * 0.034, z=0.015, axis='Y', m=M['steel'], sides=8)
                post('Bogie', (-0.036, s * 0.026, 0.016), (0.036, s * 0.026, 0.024), 0.0025, M['dark'], 4)
            blk('Chassis', 0.088, 0.046, 0.02, z=0.022, m=m, bevel=0.004)
            blk('Pv', 0.08, 0.056, 0.003, x=-0.006, z=0.043, m=M['panel'])
            post('Neck', (0.034, 0, 0.044), (0.034, 0, 0.074), 0.003, M['dark'], 6)
            blk('Head', 0.012, 0.026, 0.011, x=0.034, z=0.073, m=M['white'], bevel=0.002)
    rover(-0.32, -0.24, 0.3, M['white'])
    rover(-0.19, -0.36, -0.2, M['decal'])
    rover(-0.06, -0.24, 0.1, M['white'])
    # Test arm on a turntable, a rock course to drive over, charge posts.
    with placed((0.28, -0.26, 0.02)):
        vcyl('Turn', 0.05, 0.016, sides=24, m=M['dark'], bevel=0.003)
        vcyl('ArmBase', 0.028, 0.05, z=0.016, sides=16, m=M['decal'], bevel=0.004)
        post('ArmA', (0, 0, 0.06), (0.03, 0, 0.17), 0.013, M['decal'], 10)
        link(sphere('Elbow', 0.018, (0.03, 0, 0.17), 12, 8), M['dark'])
        post('ArmB', (0.03, 0, 0.17), (-0.09, -0.02, 0.19), 0.010, M['decal'], 10)
        link(sphere('Wrist', 0.013, (-0.09, -0.02, 0.19), 10, 6), M['dark'])
        post('ArmC', (-0.09, -0.02, 0.19), (-0.11, -0.025, 0.14), 0.007, M['steel'], 8)
        for s in (-1, 1):
            post('Grip', (-0.11, -0.025 + s * 0.008, 0.14), (-0.115, -0.025 + s * 0.012, 0.115), 0.003, M['steel'], 4)
        crate(-0.12, -0.03, 0.0, 0.06, 0.045, 0.04, M['pumpBlue'])
    for k in range(3):
        blk('Charge', 0.014, 0.014, 0.06, x=0.1, y=-0.18 - k * 0.09, z=0.02, m=M['grey'], bevel=0.002)
        lamp_box('ChargeLed', 0.1, -0.188 - k * 0.09, 0.07, M['cool'], 0.006)
    for _ in range(9):
        x, y = 0.2 + R.random() * 0.2, -0.42 + R.random() * 0.05
        o = sphere('Rock', 0.012 + R.random() * 0.010, (x, y, 0.024), 6, 4)
        link(o, M['regolith'], smooth_angle=10)


def b_cleanroom():
    slab('Slab', 0.94, 0.8)
    blk('Box', 0.68, 0.48, 0.24, y=0.06, z=0.02, m=M['white'], bevel=0.02)
    blk('Plinth', 0.69, 0.49, 0.03, y=0.06, z=0.02, m=M['grey'], bevel=0.003)
    for z in (0.1, 0.19):
        blk('Reveal', 0.683, 0.483, 0.004, y=0.06, z=z, m=M['grey'])
    # Continuous window strip in frames, along the front and one side.
    for k in range(6):
        window((-0.27 + k * 0.078, -0.181, 0.15), (0, -1, 0), 0.066, 0.032, M['cool'])
    for k in range(4):
        window((-0.341, -0.06 + k * 0.08, 0.15), (-1, 0, 0), 0.066, 0.032, M['cool'])
    # Rooftop air plant: three handlers joined by ducts, fan-filter boxes, exhausts.
    for k in range(3):
        x = -0.21 + k * 0.21
        hvac(x, 0.16, 0.26, 0.16, 0.13, 0.065, fans=2)
        blk('Duct', 0.05, 0.1, 0.035, x=x, y=0.045, z=0.27, m=M['steel'], bevel=0.004)
    blk('Trunk', 0.54, 0.05, 0.045, y=-0.02, z=0.265, m=M['steel'], bevel=0.005)
    for k in range(8):
        blk('DuctFlange', 0.005, 0.056, 0.051, x=-0.245 + k * 0.07, y=-0.02, z=0.262, m=M['grey'])
    for x in (-0.28, 0.28):
        vent(x, -0.11, 0.26, 0.09, 0.016)
    roof_rail(-0.325, 0.325, -0.17, 0.29, 0.26)
    blk('Airshower', 0.13, 0.11, 0.16, x=0.25, y=-0.23, z=0.02, m=M['white'], bevel=0.012)
    door((0.25, -0.2855, 0.022), (0, -1, 0), 0.056, 0.082, M['white'])
    blk('Canopy', 0.15, 0.05, 0.008, x=0.25, y=-0.31, z=0.13, m=M['decal'], bevel=0.002)
    ladder((0.345, 0.15, 0.03), (0.345, 0.15, 0.265), (1, 0, 0))
    # Process gases in a caged bottle store, ultrapure-water skid.
    for k in range(6):
        vtank(f'Gas{k}', 0.016, 0.1, -0.36 + (k % 3) * 0.04, -0.31 + (k // 3) * 0.04, 0.02, band=(M['red2'], M['yellow'], M['pumpBlue'])[k % 3])
    rail([(-0.39, -0.34, 0.02), (-0.25, -0.34, 0.02), (-0.25, -0.24, 0.02), (-0.39, -0.24, 0.02)], 0.09, closed=True, m=M['steel'])
    vtank('Water', 0.05, 0.2, 0.41, 0.0, 0.02, M['steel'])
    pump(0.41, -0.1, 0.02, math.pi / 2)


def b_launchpad():
    link(lathe('Pad', [(0.0, 0.0), (0.49, 0.0), (0.47, 0.03), (0.0, 0.03)], 48), M['slab'], smooth_angle=20)
    for k in range(12):
        a = k / 12 * math.tau
        link(box('Joint', (0.34, 0.004, 0.0016), (0.30 * math.cos(a), 0.30 * math.sin(a), 0.0305), (0, 0, a)), M['seam'])
    link(lathe('Ring', [(0.40, 0.0305), (0.412, 0.0305), (0.412, 0.0315), (0.40, 0.0315)], 48, cap_top=False, cap_bottom=False), M['decal'])
    # Flame trench with a deflector, launch mount with hold-downs.
    blk('Trench', 0.15, 0.36, 0.002, y=0.27, z=0.03, m=M['seam'])
    for s in (-1, 1):
        blk('TrenchWall', 0.014, 0.36, 0.02, x=s * 0.08, y=0.27, z=0.03, m=M['slab'], bevel=0.003)
    o = box('Deflector', (0.14, 0.1, 0.008), (0, 0.12, 0.05), (0.5, 0, 0))
    link(o, M['steel'])
    for x in (-0.1, 0.1):
        for y in (-0.1, 0.1):
            blk('MountLeg', 0.035, 0.035, 0.05, x, y, 0.03, m=M['dark'], bevel=0.004)
    link(lathe('Mount', [(0.075, 0.075), (0.145, 0.075), (0.145, 0.095), (0.075, 0.095), (0.075, 0.075)], 28, cap_top=False, cap_bottom=False), M['grey'])
    for k in range(8):
        a = k / 8 * math.tau
        blk('Clamp', 0.03, 0.018, 0.03, 0.105 * math.cos(a), 0.105 * math.sin(a), 0.092, m=M['decal'], bevel=0.003, rz=a)
    # Umbilical tower with landings, swing arms, hoses and a crane on top.
    lattice_tower('Tower', 0.13, 1.0, x=-0.3, z=0.03, bays=12, r=0.0055, taper=0.0)
    for z in (0.28, 0.52, 0.76, 1.0):
        blk('Landing', 0.15, 0.15, 0.006, x=-0.3, z=z + 0.03, m=M['grating'])
        roof_rail(-0.375, -0.225, -0.075, 0.075, z + 0.036)
    for z, L in ((0.42, 0.15), (0.66, 0.15), (0.88, 0.13)):
        for y in (-0.014, 0.014):
            for dz in (0, 0.028):
                post('Arm', (-0.235, y, z + dz), (-0.235 + L, y, z + dz * 0.5), 0.0035, M['decal'], 4)
        for k in range(5):
            x = -0.235 + L * k / 5
            post('ArmWeb', (x, -0.014, z), (x + L / 5, 0.014, z + 0.02), 0.002, M['decal'], 3)
        sweep('Hose', [(-0.235, 0.022, z + 0.01), (-0.17, 0.024, z - 0.04), (-0.235 + L, 0.016, z)], 0.005, M['seam'], 6, bend=0.05)
    blk('CraneCab', 0.05, 0.05, 0.035, x=-0.3, z=1.036, m=M['white'], bevel=0.004)
    post('CraneJib', (-0.34, 0, 1.08), (-0.1, 0, 1.12), 0.006, M['yellow'], 4)
    post('CraneRope', (-0.11, 0, 1.12), (-0.11, 0, 1.0), 0.0014, M['dark'], 3)
    beacon(-0.3, 0.03, 1.07, 0.013)
    for s, b in ((-1, M['decal']), (1, M['pumpBlue'])):
        sphere_tank(f'Prop{s}', 0.07, 0.34, s * 0.25, 0.11, band=b, legs=5)
        pipe([(0.34, s * 0.25, 0.045), (0.34, s * 0.14, 0.045), (0.16, s * 0.09, 0.045)], 0.007)
    # Lightning masts and floodlights.
    for a in (0.9, 2.5, 3.9, 5.4):
        x, y = 0.44 * math.cos(a), 0.44 * math.sin(a)
        post('LMast', (x, y, 0.02), (x, y, 0.5), 0.004, M['truss'], 5)
        blk('Flood', 0.035, 0.012, 0.02, x, y, 0.28, m=M['dark'], rz=a + math.pi / 2)
        lamp_box('FloodL', x * 0.98, y * 0.98, 0.29, M['cool'], 0.013)


def b_massdriver():
    # A long electromagnetic launch rail climbing out of the footprint.
    n = 20
    at = lambda t: Vector((-0.45 + t * 1.2, 0, 0.05 + t * t * 0.55))
    for k in range(n):
        p, q = at(k / n), at((k + 1) / n)
        ang = math.atan2(q.z - p.z, q.x - p.x)
        for s in (-1, 1):
            post('Rail', p + Vector((0, s * 0.026, 0)), q + Vector((0, s * 0.026, 0)), 0.006, M['steel'], 6)
            post('Chord', p + Vector((0, s * 0.036, -0.035)), q + Vector((0, s * 0.036, -0.035)), 0.005, M['truss'], 4)
            post('Web', p + Vector((0, s * 0.026, 0)), q + Vector((0, s * 0.036, -0.035)), 0.0028, M['truss'], 4)
        post('Tie', p + Vector((0, -0.036, -0.035)), p + Vector((0, 0.036, -0.035)), 0.003, M['truss'], 4)
        # Drive coil: copper winding in a clamped yoke with its feed box.
        with placed(matrix=Matrix.Translation((p + q) / 2 + Vector((0, 0, 0.022))) @ Matrix.Rotation(math.pi / 2 - ang, 4, 'Y')):
            link(lathe('Coil', [(0.056, -0.010), (0.056, 0.010), (0.043, 0.010), (0.043, -0.010), (0.056, -0.010)], 18, cap_top=False, cap_bottom=False), M['foil'])
            for z in (-0.012, 0.012):
                link(lathe('Yoke', [(0.060, z - 0.002), (0.060, z + 0.002), (0.041, z + 0.002), (0.041, z - 0.002), (0.060, z - 0.002)], 18, cap_top=False, cap_bottom=False), M['dark'])
            link(box('Feed', (0.016, 0.02, 0.024), (0, 0.062, 0)), M['grey'])
        if k % 2 == 0:
            h = p.z - 0.035
            if h > 0.03:
                for s in (-1, 1):
                    post('Pier', (p.x, s * 0.07 * min(1, 0.5 + h), 0), (p.x, s * 0.03, h), 0.006, M['grey'], 6)
                    blk('PierFoot', 0.04, 0.035, 0.012, p.x, s * 0.07 * min(1, 0.5 + h), m=M['slab'], bevel=0.003)
                if h > 0.12:
                    post('PierX', (p.x, -0.055, h * 0.3), (p.x, 0.04, h * 0.75), 0.003, M['truss'], 4)
                    post('PierX', (p.x, 0.055, h * 0.3), (p.x, -0.04, h * 0.75), 0.003, M['truss'], 4)
    cable_tray((-0.42, 0.1), (0.48, 0.1), 0.014)
    # Loading house, capacitor hall with bus bars, cooling, a payload on the rail.
    blk('Loader', 0.13, 0.2, 0.13, x=-0.43, m=M['white'], bevel=0.006)
    door((-0.43, -0.1005, 0.0), (0, -1, 0), 0.048, 0.07)
    window((-0.4955, 0.03, 0.09), (-1, 0, 0), 0.06, 0.028)
    hvac(-0.43, 0.03, 0.13, 0.09, 0.08, 0.035)
    blk('CapPad', 0.52, 0.24, 0.014, x=-0.08, y=0.33, m=M['slab'], bevel=0.003)
    for i in range(6):
        for j in range(2):
            x, y = -0.28 + i * 0.075, 0.285 + j * 0.09
            blk('Cap', 0.055, 0.07, 0.09, x, y, 0.014, m=M['grey'], bevel=0.004)
            for s in (-1, 1):
                vcyl('Bushing', 0.007, 0.028, x, y + s * 0.02, 0.104, 8, m=M['decal'])
    for j in range(2):
        for s in (-1, 1):
            hcyl('Bus', 0.004, 0.42, x=-0.09, y=0.285 + j * 0.09 + s * 0.02, z=0.135, m=M['foil'], sides=6)
    pipe([(-0.09, 0.265, 0.135), (-0.09, 0.2, 0.135), (-0.09, 0.1, 0.03)], 0.006, M['foil'])
    hvac(0.25, 0.33, 0.0, 0.1, 0.16, 0.07, fans=1)
    crate(-0.36, 0, 0.06, 0.05, 0.034, 0.03, M['yellow'])
    crate(-0.33, -0.28, 0, m=M['yellow'])
    crate(-0.23, -0.28, 0, m=M['yellow'])
    beacon(0.75, 0, 0.66, 0.012)


BUILDINGS = {
    'outpost': b_outpost, 'habitat': b_habitat, 'berm': b_berm, 'solar': b_solar, 'reactor': b_reactor,
    'rectenna': b_rectenna, 'icemine': b_icemine, 'atmo': b_atmo, 'greenhouse': b_greenhouse,
    'sabatier': b_sabatier, 'mine': b_mine, 'chem': b_chem, 'fab': b_fab, 'pad': b_pad,
    'commtower': b_commtower, 'gestation': b_gestation, 'pfc': b_pfc, 'deepdrill': b_deepdrill,
    'depot': b_depot, 'lab': b_lab, 'robotworks': b_robotworks, 'cleanroom': b_cleanroom,
    'launchpad': b_launchpad, 'massdriver': b_massdriver,
}


def build_scaffold():
    """One bay of scaffolding, 1 x 1 x 1 around the origin's column, stretched over a building site by the game."""
    start = len(PARTS)
    h = 0.5
    for x in (-h, -h / 3, h / 3, h):
        for y in (-h, h):
            for p in ({(x, y), (y, x)}):
                post('Standard', (p[0], p[1], 0), (p[0], p[1], 1), 0.0045, M['steel'], 5)
    c = [(-h, -h), (h, -h), (h, h), (-h, h)]
    for k in range(1, 5):
        z = k / 4
        for a, b in zip(c, c[1:] + c[:1]):
            post('Ledger', (*a, z), (*b, z), 0.004, M['steel'], 4)
            post('Guard', (*a, z - 0.12), (*b, z - 0.12), 0.003, M['yellow'], 4)
            if k < 4:
                mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
                along = a[1] == b[1]
                blk('Boards', 0.98 if along else 0.05, 0.05 if along else 0.98, 0.006, mx * 0.95, my * 0.95, z, m=M['grating'])
    for a, b in zip(c, c[1:] + c[:1]):
        post('Brace', (*a, 0), (*b, 1), 0.0028, M['yellow'], 4)
    return join(PARTS[start:], 'Scaffold')


def build_crane():
    start = len(PARTS)
    lattice_tower('Mast', 0.06, 0.9, bays=14, r=0.004, taper=0.0)
    blk('Base', 0.14, 0.14, 0.03, m=M['slab'], bevel=0.004)
    for x in (-0.045, 0.045):
        for y in (-0.045, 0.045):
            blk('Ballast', 0.04, 0.04, 0.03, x, y, 0.03, m=M['slab'], bevel=0.004)
    mast = join(PARTS[start:], 'CraneMast')
    start = len(PARTS)
    vcyl('Slew', 0.034, 0.014, z=0.0, sides=18, m=M['dark'])
    blk('SlewTop', 0.055, 0.055, 0.022, z=0.012, m=M['yellow'], bevel=0.003)

    def boom(x0, x1, w, h, z, bays):
        """Triangular lattice boom along X."""
        for s in (-1, 1):
            post('Chord', (x0, s * w, z), (x1, s * w, z), 0.003, M['yellow'], 4)
        post('Top', (x0, 0, z + h), (x1, 0, z + h), 0.003, M['yellow'], 4)
        for k in range(bays):
            a, b = x0 + (x1 - x0) * k / bays, x0 + (x1 - x0) * (k + 1) / bays
            for s in (-1, 1):
                post('Web', (a, s * w, z), ((a + b) / 2, 0, z + h), 0.0018, M['yellow'], 3)
                post('Web', ((a + b) / 2, 0, z + h), (b, s * w, z), 0.0018, M['yellow'], 3)
            post('Cross', (a, -w, z), (a, w, z), 0.0018, M['yellow'], 3)
    boom(0.0, 0.52, 0.013, 0.024, 0.034, 16)
    boom(-0.24, 0.0, 0.013, 0.02, 0.034, 6)
    post('Peak', (0, 0, 0.034), (0, 0, 0.13), 0.005, M['yellow'], 4)
    for x in (0.2, 0.42, -0.2):
        post('Pendant', (0, 0, 0.128), (x, 0, 0.056), 0.0013, M['dark'], 3)
    for k in range(3):
        blk('Weight', 0.02, 0.045, 0.05, x=-0.225 + k * 0.022, z=-0.012, m=M['slab'], bevel=0.003)
    blk('CabC', 0.034, 0.03, 0.036, x=0.018, y=-0.04, z=0.0, m=M['white'], bevel=0.004)
    window((0.0355, -0.04, 0.02), (1, 0, 0), 0.02, 0.018, M['cool'])
    blk('Trolley', 0.024, 0.03, 0.008, x=0.35, z=0.024, m=M['dark'])
    for s in (-1, 1):
        post('Hook', (0.35, s * 0.006, 0.024), (0.35, 0, -0.24), 0.0011, M['dark'], 3)
    blk('HookBlock', 0.012, 0.01, 0.02, x=0.35, z=-0.26, m=M['yellow'], bevel=0.002)
    lamp_box('Tip', 0.522, 0, 0.055, M['red'], 0.012)
    jib = join(PARTS[start:], 'CraneJib')
    return mast, jib


def main():
    reset()
    make_materials()
    objs = []
    for name, fn in BUILDINGS.items():
        start = len(PARTS)
        fn()
        objs.append(join(PARTS[start:], f'B_{name}'))
    mast, jib = build_crane()
    scaffold = build_scaffold()
    export_glb(objs + [mast, jib, scaffold], 'buildings.glb')
    if not DO_RENDER:
        return
    # Contact sheet: 6 x 4 on a regolith plain, crane on site.
    for i, o in enumerate(objs):
        o.location = ((i % 6) * 1.35, -(i // 6) * 1.35, 0)
    mast.location = (6.3, 0.5, 0)
    jib.location = (6.3, 0.5, 0.9)
    scaffold.location = (-1.35, 0, 0)
    setup_render()
    camera((3.4, -9.6, 6.6), (3.4, -2.0, 0.1), lens=40)
    render('buildings_sheet', res=(2000, 1300))
    camera((-1.6, -2.4, 1.6), (0.7, 0.0, 0.15), lens=40)
    render('buildings_closeup', res=(1600, 1000))


if __name__ == '__main__':
    main()
