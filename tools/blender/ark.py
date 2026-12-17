"""
Orbital Dawn: the colony ark (hull, spinning habitat ring, module kit), built from code.

Run headless (from the repo root):

    "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --factory-startup --python tools/blender/ark.py

Outputs:
    src/models/ark.glb        root meshes:
                                ArkHull    spine truss, command section, tanks, reactor, radiators, engine
                                ArkRing    habitat ring + spokes + hub, centred at the origin (the game spins it about Z)
                                Mod_<id>   one per ark module, centred at the origin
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

M = {}
ALONG_Z = (math.pi / 2, 0, 0)   # Blender rotation that lays a Z-axis primitive along three.js Z


def T(x, y, z):
    """three.js point -> Blender point."""
    return (x, -z, y)


def make_materials():
    M['hull'] = mat('Hull', srgb(0xd4d8dc), metal=0.25, rough=0.45)
    M['hullDark'] = mat('HullDark', srgb(0x4a4f56), metal=0.6, rough=0.5)
    M['truss'] = mat('Truss', srgb(0x8c939b), metal=0.8, rough=0.4)
    M['seam'] = mat('Seam', srgb(0x23262b), metal=0.4, rough=0.6)
    M['foil'] = mat('Foil', srgb(0xc99a3c), metal=1.0, rough=0.28)
    M['tank'] = mat('TankWhite', srgb(0xe8e4da), metal=0.0, rough=0.65)
    M['radiator'] = mat('Radiator', srgb(0xe9e6de), metal=0.05, rough=0.7)
    M['engine'] = mat('Engine', srgb(0x8d8780), metal=0.9, rough=0.42)
    M['panel'] = mat('Solar', srgb(0x1b2a52), metal=0.5, rough=0.3)
    M['window'] = mat('Window', srgb(0x0d1a22), rough=0.1, emit=srgb(0x9fe8ff), emit_strength=3.0)
    M['warm'] = mat('WarmLight', srgb(0x302010), rough=0.4, emit=srgb(0xffc070), emit_strength=3.0)
    M['green'] = mat('FarmGlow', srgb(0x0c2a12), rough=0.2, emit=srgb(0x6ff08a), emit_strength=2.5)
    M['red'] = mat('NavRed', srgb(0x300808), rough=0.4, emit=srgb(0xff3030), emit_strength=5.0)
    M['navGreen'] = mat('NavGreen', srgb(0x083010), rough=0.4, emit=srgb(0x30ff60), emit_strength=5.0)
    M['decal'] = mat('Decal', srgb(0xd36a1f), metal=0.1, rough=0.5)
    M['reactor'] = mat('ReactorGlow', srgb(0x102030), rough=0.3, emit=srgb(0x66ccff), emit_strength=4.0)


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


# ── Hull ──────────────────────────────────────────────────────────────────

def build_hull():
    start = len(PARTS)
    # Spine: square lattice truss with a dark service core.
    z0, z1, h = -0.43, 0.44, 0.032
    link(tcyl('Core', 0.016, z1 - z0, (0, 0, (z0 + z1) / 2), 12), M['hullDark'])
    corners = [(h, h), (-h, h), (-h, -h), (h, -h)]
    for i, (x, y) in enumerate(corners):
        link(tstrut(f'Longeron{i}', (x, y, z0), (x, y, z1), 0.0045), M['truss'])
    bays = 17
    for k in range(bays + 1):
        z = z0 + (z1 - z0) * k / bays
        for i in range(4):
            (xa, ya), (xb, yb) = corners[i], corners[(i + 1) % 4]
            link(tstrut(f'Frame{k}{i}', (xa, ya, z), (xb, yb, z), 0.003, 4), M['truss'])
            if k < bays:
                zn = z0 + (z1 - z0) * (k + 1) / bays
                if k % 2:
                    link(tstrut(f'Diag{k}{i}', (xa, ya, z), (xb, yb, zn), 0.002, 4), M['truss'])
                else:
                    link(tstrut(f'Diag{k}{i}', (xb, yb, z), (xa, ya, zn), 0.002, 4), M['truss'])

    # Command section at the nose: pressurised drum, window band, docking port.
    link(tlathe('Command', [(0.045, 0.40), (0.068, 0.42), (0.072, 0.49), (0.058, 0.52), (0.036, 0.545), (0.0, 0.545)], 24, cap_bottom=False), M['hull'], bevel=0.002)
    link(tlathe('CommandBand', [(0.0735, 0.455), (0.0735, 0.47), (0.06, 0.47)], 24, cap_bottom=False), M['seam'])
    for i in range(12):
        a = i / 12 * math.tau
        link(tbox(f'Bridge{i}', (0.006, 0.012, 0.008), polar(0.073, a, 0.462), a), M['window'])
    link(tlathe('DockPort', [(0.03, 0.545), (0.03, 0.565), (0.024, 0.565), (0.024, 0.555)], 24, cap_bottom=False, cap_top=False), M['hullDark'])
    link(tbox('DockLight', (0.006, 0.006, 0.004), (0, 0.032, 0.56)), M['warm'])
    # RCS clusters on the command drum.
    for i in range(4):
        a = i / 4 * math.tau + math.pi / 4
        link(tbox(f'RCS{i}', (0.014, 0.014, 0.014), polar(0.074, a, 0.43), a), M['hullDark'], bevel=0.002)
    # Backup solar wings and a high-gain dish.
    for side in (-1, 1):
        link(tstrut(f'WingBoom{side}', (side * 0.07, 0, 0.43), (side * 0.07 + side * 0.04, 0, 0.43), 0.003), M['truss'])
        wing = tbox(f'Wing{side}', (0.16, 0.002, 0.065), (side * 0.19, 0, 0.43))
        link(wing, M['panel'])
        for k in range(5):
            link(tbox(f'WingRib{side}{k}', (0.002, 0.003, 0.066), (side * (0.12 + k * 0.035), 0, 0.43)), M['truss'])
    link(tstrut('DishMast', (0, 0.068, 0.49), (0, 0.11, 0.50), 0.003), M['truss'])
    dish = tlathe('Dish', [(0.0, 0.0), (0.012, 0.002), (0.026, 0.008)], 20, cap_top=False, cap_bottom=False)
    dish.location = T(0, 0.115, 0.50)
    dish.rotation_euler = (math.radians(-30), 0, 0)
    dish.modifiers.new('Solidify', 'SOLIDIFY').thickness = 0.0015
    link(dish, M['hull'])

    # Habitat ring bearing (the ring itself is ArkRing and spins).
    link(tcyl('Bearing', 0.05, 0.05, (0, 0, 0.33), 24), M['hullDark'], bevel=0.002)
    link(tcyl('BearingCollar', 0.056, 0.012, (0, 0, 0.30), 24), M['hull'])
    link(tcyl('BearingCollar2', 0.056, 0.012, (0, 0, 0.36), 24), M['hull'])

    # Lander docking cradles (the game hangs up to three landers here).
    for i in range(3):
        a = (i / 3) * math.tau + 0.5
        link(tstrut(f'Cradle{i}', polar(0.03, a, 0.09), polar(0.12, a, 0.09), 0.004), M['hullDark'])
        link(tbox(f'CradleClamp{i}', (0.012, 0.03, 0.02), polar(0.118, a, 0.09), a), M['hullDark'], bevel=0.002)

    # Module mounting rails: the modules clip onto these (4 columns).
    for c in range(4):
        a = c / 4 * math.tau + math.pi / 4
        link(tbox(f'Rail{c}', (0.006, 0.012, 0.43), polar(0.044, a, 0.06), a), M['hullDark'])

    # Propellant: four insulated hydrogen tanks between the radiator planes.
    for i in range(4):
        a = i / 4 * math.tau + math.pi / 4
        x, y, _ = polar(0.088, a, 0)
        link(tlathe(f'Tank{i}', _capsule_profile(0.048, 0.19, 8), 20, loc=(x, y, -0.22)), M['tank'])
        for zb in (-0.28, -0.22, -0.16):
            link(tlathe(f'TankBand{i}{zb}', [(0.0495, zb - 0.004), (0.0495, zb + 0.004)], 20, loc=(x, y, 0), cap_top=False, cap_bottom=False), M['seam'])
        link(tstrut(f'TankStrut{i}', polar(0.035, a, -0.13), polar(0.07, a, -0.14), 0.003), M['truss'])
        link(tstrut(f'TankStrutB{i}', polar(0.035, a, -0.31), polar(0.07, a, -0.30), 0.003), M['truss'])

    # Radiators: long panels edge-on to the reactor, in the shield's shadow.
    for side in (-1, 1):
        link(tstrut(f'RadBoom{side}', (side * 0.03, 0, -0.26), (side * 0.06, 0, -0.26), 0.005), M['hullDark'])
        link(tcyl(f'Manifold{side}', 0.006, 0.2, (side * 0.062, 0, -0.26), 8), M['hullDark'])
        for k in range(4):
            x = side * (0.075 + k * 0.1)
            link(tbox(f'Radiator{side}{k}', (0.095, 0.003, 0.16), (x + side * 0.0475, 0, -0.26)), M['radiator'])
            link(tbox(f'RadJoint{side}{k}', (0.004, 0.005, 0.162), (side * (0.075 + k * 0.1), 0, -0.26)), M['hullDark'])
            for r in range(6):
                link(tbox(f'RadRib{side}{k}{r}', (0.09, 0.004, 0.002), (x + side * 0.0475, 0, -0.33 + r * 0.028)), M['seam'])
        link(sphere(f'Nav{side}', 0.007, T(side * 0.48, 0, -0.26), 8, 6), M['navGreen'] if side > 0 else M['red'])

    # Reactor: shadow shield cone, gold reactor vessel, glowing core ring.
    link(tlathe('Shield', [(0.012, -0.36), (0.075, -0.305), (0.075, -0.297), (0.0, -0.297)], 32), M['hullDark'], bevel=0.002)
    link(tcyl('Reactor', 0.028, 0.06, (0, 0, -0.39), 20), M['foil'], bevel=0.002)
    link(tcyl('ReactorCore', 0.0285, 0.008, (0, 0, -0.39), 20), M['reactor'])
    link(tcyl('ReactorBoom', 0.01, 0.06, (0, 0, -0.335), 10), M['hullDark'])

    # Main engine: thrust frame, turbopumps, regeneratively cooled bell.
    link(tlathe('ThrustFrame', [(0.03, -0.42), (0.045, -0.425), (0.045, -0.435), (0.0, -0.435)], 16), M['hullDark'], bevel=0.002)
    for i in range(3):
        a = i / 3 * math.tau
        link(tcyl(f'Pump{i}', 0.008, 0.03, (0.03 * math.cos(a), 0.03 * math.sin(a), -0.445), 10), M['engine'])
    bell = tlathe('Bell', [(0.02, -0.44), (0.026, -0.455), (0.045, -0.49), (0.066, -0.52)], 32, cap_top=False, cap_bottom=False)
    bell.modifiers.new('Solidify', 'SOLIDIFY').thickness = 0.002
    link(bell, M['engine'])
    link(tlathe('BellLip', [(0.067, -0.522), (0.067, -0.516), (0.064, -0.516)], 32, cap_top=False, cap_bottom=False), M['hullDark'])
    # Hazard stripe at the reactor end of the spine.
    link(tlathe('Hazard', [(0.035, -0.29), (0.035, -0.28)], 4, cap_top=False, cap_bottom=False, phase=math.pi / 4), M['decal'])
    return join(PARTS[start:], 'ArkHull')


def _capsule_profile(r, length, n):
    """(radius, z) profile of a capsule centred at z = 0, total length `length`."""
    half = length / 2 - r
    pts = []
    for k in range(n + 1):
        t = -math.pi / 2 + math.pi / 2 * k / n
        pts.append((r * math.cos(t), -half + r * math.sin(t)))
    for k in range(n + 1):
        t = math.pi / 2 * k / n
        pts.append((r * math.cos(t), half + r * math.sin(t)))
    pts[0] = (0.0, pts[0][1])
    pts[-1] = (0.0, pts[-1][1])
    return pts


# ── Habitat ring (spins) ──────────────────────────────────────────────────

def build_ring():
    start = len(PARTS)
    # Segmented torus: 24 flat-sided pressure segments with joints.
    segs = 24
    R, r = 0.22, 0.026
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=segs, minor_segments=8, location=(0, 0, 0))
    ring = bpy.context.active_object
    ring.rotation_euler = ALONG_Z
    link(ring, M['hull'], bevel=0.0015, smooth_angle=50)
    for i in range(segs):
        a = (i + 0.5) / segs * math.tau
        # Joint collars between segments, their axis along the ring's tangent.
        j = cyl(f'Joint{i}', r + 0.002, 0.006, 10)
        tangent = Vector(T(-math.sin(a), math.cos(a), 0))
        j.matrix_world = Matrix.Translation(T(R * math.cos(a), R * math.sin(a), 0)) @ tangent.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        link(j, M['hullDark'])
    # Window band on the outer face, warm and cool cabins.
    for i in range(segs * 2):
        a = i / (segs * 2) * math.tau
        link(tbox(f'RingWin{i}', (0.004, 0.006, 0.012), polar(R + r - 0.0005, a, 0), a), M['warm'] if i % 3 == 0 else M['window'])
    # Hub and spokes (spokes are elevator shafts).
    link(tcyl('Hub', 0.058, 0.04, (0, 0, 0), 24), M['hull'], bevel=0.002)
    for i in range(4):
        a = i / 4 * math.tau
        link(tstrut(f'Spoke{i}', polar(0.058, a, 0), polar(R - r + 0.002, a, 0), 0.008, 8), M['hullDark'])
        link(tbox(f'SpokeCar{i}', (0.012, 0.018, 0.012), polar(0.12, a, 0), a), M['hull'], bevel=0.002)
    for i in range(4):
        a = i / 4 * math.tau + math.pi / 4
        link(tstrut(f'Tie{i}', polar(0.058, a, 0), polar(R - r + 0.002, a, 0), 0.0025, 4), M['truss'])
    return join(PARTS[start:], 'ArkRing')


# ── Module kit ────────────────────────────────────────────────────────────
# Each module: long axis along three.js Z, centred, outward face toward +X.

SLOTS = {
    'stasis': 2, 'embryo': 1, 'farm': 1, 'printer': 1, 'assembly': 2, 'methalox': 1, 'hydrogen': 1,
    'reactorFuel': 1, 'cargo': 1, 'hangar': 2, 'medbay': 1, 'lab': 1, 'shield': 1, 'payload': 1,
}


def module_len(mid):
    return SLOTS[mid] * 0.1 - 0.012


def end_rings(prefix, r, L, sides=12, m=None):
    for s in (-1, 1):
        # Inset a little so its cap never shares a plane with the body's (no z-fighting).
        link(tcyl(f'{prefix}End{s}', r + 0.002, 0.005, (0, 0, s * (L / 2 - 0.004)), sides), m or M['hullDark'])


def build_module(mid):
    start = len(PARTS)
    L = module_len(mid)
    if mid == 'stasis':
        link(tcyl('Body', 0.036, L, (0, 0, 0), 6), M['hull'], bevel=0.002)
        link(tcyl('Band', 0.038, 0.02, (0, 0, 0), 6), M['foil'])
        for k in range(8):
            z = -L / 2 + 0.018 + k * (L - 0.036) / 7
            if abs(z) < 0.014:
                continue
            link(tbox(f'Pod{k}', (0.003, 0.02, 0.008), (0.0315, 0, z)), M['window'])
        end_rings('S', 0.036, L, 6)
    elif mid == 'embryo':
        link(tcyl('Body', 0.03, L, (0, 0, 0), 16), M['tank'], bevel=0.002)
        for z in (-0.025, 0, 0.025):
            link(tcyl(f'Rib{z}', 0.032, 0.005, (0, 0, z), 16), M['seam'])
        link(tbox('Fin', (0.02, 0.002, L * 0.7), (0.04, 0, 0)), M['radiator'])
        link(tbox('Lamp', (0.004, 0.008, 0.008), (0.031, 0.012, 0.03)), M['window'])
        end_rings('E', 0.03, L)
    elif mid == 'farm':
        link(tcyl('Body', 0.034, L, (0, 0, 0), 12), M['hull'], bevel=0.002)
        for k in range(4):
            z = -0.03 + k * 0.02
            link(tcyl(f'Glass{k}', 0.0345, 0.012, (0, 0, z), 12), M['green'])
        end_rings('F', 0.034, L)
    elif mid == 'printer':
        link(tbox('Body', (0.06, 0.05, L), (0, 0, 0)), M['hullDark'], bevel=0.004)
        for k in range(4):
            link(tbox(f'Vent{k}', (0.002, 0.03, 0.006), (0.031, 0, -0.03 + k * 0.012)), M['seam'])
        link(tbox('Hatch', (0.002, 0.02, 0.018), (0.031, 0, 0.025)), M['hull'])
        link(tbox('Lamp1', (0.003, 0.006, 0.006), (0.031, 0.018, 0.012)), M['warm'])
        link(tbox('Lamp2', (0.003, 0.006, 0.006), (0.031, -0.018, -0.012)), M['warm'])
    elif mid == 'assembly':
        link(tbox('Body', (0.065, 0.06, L), (0, 0, 0)), M['hullDark'], bevel=0.004)
        link(tbox('Strip', (0.002, 0.008, L * 0.85), (0.0335, 0.02, 0)), M['warm'])
        link(tbox('Door', (0.002, 0.04, 0.06), (0.0335, -0.005, -0.04)), M['hull'])
        # A folded manipulator arm on the outer face.
        link(tstrut('ArmA', (0.034, -0.01, 0.03), (0.05, -0.01, 0.06), 0.003), M['truss'])
        link(tstrut('ArmB', (0.05, -0.01, 0.06), (0.045, -0.01, 0.085), 0.0025), M['truss'])
        link(tbox('ArmBase', (0.006, 0.012, 0.012), (0.035, -0.01, 0.03)), M['hull'])
    elif mid in ('methalox', 'hydrogen'):
        r = 0.032 if mid == 'methalox' else 0.034
        link(tlathe('Tank', _capsule_profile(r, L, 6), 16), M['tank'] if mid == 'methalox' else M['foil'])
        link(tcyl('Girth', r + 0.0015, 0.006, (0, 0, 0), 16), M['seam'])
        link(tbox('Stripe', (0.002, 0.01, L * 0.5), (r + 0.0005, 0, 0)), M['decal'] if mid == 'methalox' else M['hull'])
    elif mid == 'reactorFuel':
        link(tcyl('Body', 0.024, L, (0, 0, 0), 8), M['hullDark'], bevel=0.002)
        for k in range(3):
            a = k / 3 * math.tau
            link(tcyl(f'Cask{k}', 0.011, L * 0.8, (0.022 * math.cos(a), 0.022 * math.sin(a), 0), 10), M['foil'])
        link(tcyl('Hazard', 0.026, 0.008, (0, 0, 0.03), 8), M['decal'])
    elif mid == 'cargo':
        link(tbox('Body', (0.06, 0.06, L), (0, 0, 0)), M['hull'], bevel=0.003)
        for z in (-0.022, 0.0, 0.022):
            link(tbox(f'Seam{z}', (0.062, 0.062, 0.002), (0, 0, z)), M['seam'])
        link(tbox('Label', (0.002, 0.02, 0.012), (0.031, 0.012, 0.033)), M['decal'])
    elif mid == 'hangar':
        link(tbox('Body', (0.07, 0.07, L), (0, 0, 0)), M['hullDark'], bevel=0.004)
        link(tbox('Bay', (0.002, 0.055, L * 0.7), (0.0355, 0, 0)), M['seam'])
        for z in (-L * 0.35, L * 0.35):
            for y in (-0.03, 0.03):
                link(tbox(f'BayLight{z}{y}', (0.003, 0.005, 0.005), (0.036, y, z)), M['window'])
        link(tbox('Stripe', (0.002, 0.07, 0.006), (0.0355, 0, L * 0.4)), M['decal'])
    elif mid == 'medbay':
        link(tcyl('Body', 0.032, L, (0, 0, 0), 16), M['tank'], bevel=0.002)
        link(tbox('CrossV', (0.002, 0.006, 0.02), (0.0325, 0, 0)), M['red'])
        link(tbox('CrossH', (0.002, 0.02, 0.006), (0.0325, 0, 0)), M['red'])
        link(tcyl('Band', 0.033, 0.005, (0, 0, 0.03), 16), M['seam'])
        end_rings('M', 0.032, L)
    elif mid == 'lab':
        link(tcyl('Body', 0.03, L, (0, 0, 0), 16), M['hull'], bevel=0.002)
        dome = sphere('Dome', 0.02, T(0.03, 0, 0.01), 14, 8)
        link(dome, M['radiator'])
        link(tstrut('Boom', (0.03, 0.01, -0.02), (0.06, 0.02, -0.03), 0.002), M['truss'])
        link(tbox('Sensor', (0.008, 0.008, 0.012), (0.062, 0.02, -0.03)), M['foil'])
        end_rings('L', 0.03, L)
    elif mid == 'shield':
        link(tcyl('Body', 0.04, L, (0, 0, 0), 16), M['hullDark'], bevel=0.002)
        for k in range(5):
            link(tcyl(f'Rib{k}', 0.0415, 0.004, (0, 0, -0.032 + k * 0.016), 16), M['truss'])
    else:  # payload: a stowed satellite in a cradle
        link(tbox('Bus', (0.04, 0.04, L * 0.6), (0, 0, 0)), M['foil'], bevel=0.002)
        link(tbox('Panels', (0.004, 0.036, L * 0.9), (0.025, 0, 0)), M['panel'])
        dish = tlathe('Dish', [(0.0, 0.0), (0.008, 0.002), (0.016, 0.006)], 14, cap_top=False, cap_bottom=False)
        dish.location = T(0, 0, L * 0.3)
        dish.modifiers.new('Solidify', 'SOLIDIFY').thickness = 0.0015
        link(dish, M['radiator'])
        for s in (-1, 1):
            link(tbox(f'Cradle{s}', (0.05, 0.05, 0.004), (0, 0, s * (L / 2 - 0.002))), M['truss'])
    return join(PARTS[start:], f'Mod_{mid}')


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
    make_materials()
    hull = build_hull()
    ring = build_ring()
    mods = {mid: build_module(mid) for mid in SLOTS}
    export_glb([hull, ring, *mods.values()], 'ark.glb')
    if not DO_RENDER:
        return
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
    camera((2.72, -2.3, 0.95), (2.72, 0, 0.18), lens=50)
    render('ark_modules', res=(1800, 900))


if __name__ == '__main__':
    main()
