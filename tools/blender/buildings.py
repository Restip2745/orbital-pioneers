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

M = {}


def make_materials():
    M['white'] = mat('White', srgb(0xe6e3dc), metal=0.1, rough=0.6)
    M['grey'] = mat('Grey', srgb(0x8a8f96), metal=0.5, rough=0.5)
    M['dark'] = mat('Dark', srgb(0x44484e), metal=0.6, rough=0.5)
    M['seam'] = mat('Seam', srgb(0x23262b), metal=0.4, rough=0.6)
    M['regolith'] = mat('Regolith', srgb(0x8a5a40), rough=1.0)
    M['bags'] = mat('Sandbags', srgb(0x7a5a46), rough=0.95)
    M['slab'] = mat('Slab', srgb(0x6a645e), rough=0.95)
    M['foil'] = mat('Foil', srgb(0xc99a3c), metal=1.0, rough=0.28)
    M['panel'] = mat('Solar', srgb(0x1b2a52), metal=0.5, rough=0.3)
    M['radiator'] = mat('Radiator', srgb(0xe9e6de), metal=0.05, rough=0.7)
    M['glass'] = mat('Glass', srgb(0x1c4a2a), rough=0.15, emit=srgb(0x6ff08a), emit_strength=1.6)
    M['warmGlass'] = mat('WarmGlass', srgb(0x4a3018), rough=0.15, emit=srgb(0xffc070), emit_strength=1.8)
    M['warm'] = mat('WarmLight', srgb(0x302010), rough=0.4, emit=srgb(0xffc070), emit_strength=3.0)
    M['cool'] = mat('CoolLight', srgb(0x0d1a22), rough=0.2, emit=srgb(0x9fe8ff), emit_strength=3.0)
    M['red'] = mat('RedLight', srgb(0x300808), rough=0.4, emit=srgb(0xff3030), emit_strength=5.0)
    M['decal'] = mat('Decal', srgb(0xd36a1f), metal=0.1, rough=0.5)
    M['reactor'] = mat('ReactorGlow', srgb(0x102030), rough=0.3, emit=srgb(0x66ccff), emit_strength=4.0)
    M['truss'] = mat('Truss', srgb(0x9aa0a6), metal=0.8, rough=0.4)


# ── small helpers (Blender coordinates, Z up, footprint in XY) ────────────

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


def dome(name, r, x=0, y=0, z=0, m=None, seg=20, squash=1.0):
    bm_obj = sphere(name, r, (x, y, z), seg, seg // 2)
    me = bm_obj.data
    import bmesh as _b
    bm = _b.new()
    bm.from_mesh(me)
    _b.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -1e-6], context='VERTS')
    bm.to_mesh(me)
    bm.free()
    bm_obj.scale = (1, 1, squash)
    return link(bm_obj, m, smooth_angle=60)


def post(name, a, b, r=0.008, m=None, sides=6):
    return link(strut(name, a, b, r, sides), m or M['dark'])


def light(name, x, y, z, m=None, s=0.018):
    return link(box(name, (s, s, s), (x, y, z)), m or M['warm'])


def sandbag_ring(prefix, r, h=0.06, sides=24):
    link(lathe(prefix, [(r - 0.04, 0.0), (r + 0.03, 0.0), (r + 0.01, h), (r - 0.04, h)], sides), M['bags'], bevel=0.006)


def slab(prefix, sx, sy, h=0.02):
    blk(prefix, sx, sy, h, m=M['slab'], bevel=0.004)


def lattice_tower(prefix, w, h, x=0, y=0, z=0, bays=6, r=0.006):
    c = [(-w / 2, -w / 2), (w / 2, -w / 2), (w / 2, w / 2), (-w / 2, w / 2)]
    for i, (cx, cy) in enumerate(c):
        post(f'{prefix}Leg{i}', (x + cx, y + cy, z), (x + cx * 0.6, y + cy * 0.6, z + h), r, M['truss'])
    for k in range(bays):
        t0, t1 = k / bays, (k + 1) / bays
        s0, s1 = 1 - 0.4 * t0, 1 - 0.4 * t1
        for i in range(4):
            (ax, ay), (bx, by) = c[i], c[(i + 1) % 4]
            post(f'{prefix}D{k}{i}', (x + ax * s0, y + ay * s0, z + h * t0), (x + bx * s1, y + by * s1, z + h * t1), r * 0.6, M['truss'], 4)
            post(f'{prefix}H{k}{i}', (x + ax * s1, y + ay * s1, z + h * t1), (x + bx * s1, y + by * s1, z + h * t1), r * 0.6, M['truss'], 4)


# ── Buildings ─────────────────────────────────────────────────────────────

def b_outpost():
    slab('Slab', 0.9, 0.9)
    vcyl('Core', 0.3, 0.3, z=0.02, sides=24, m=M['white'], bevel=0.006)
    dome('Dome', 0.3, z=0.32, m=M['white'], squash=0.7)
    sandbag_ring('Bags', 0.32, 0.12)
    for i in range(10):
        a = i / 10 * math.tau
        if abs(math.sin(a)) > 0.95:
            continue
        light(f'Win{i}', 0.302 * math.cos(a), 0.302 * math.sin(a), 0.22, s=0.02)
    # Airlock to the front and a suitport bay to the side.
    hcyl('Airlock', 0.08, 0.22, y=-0.36, z=0.11, axis='Y', m=M['white'], bevel=0.004)
    blk('AirlockDoor', 0.09, 0.01, 0.11, y=-0.47, z=0.05, m=M['dark'])
    light('AirlockLight', 0, -0.47, 0.18, M['warm'])
    blk('Suitports', 0.12, 0.16, 0.14, x=0.36, z=0.02, m=M['grey'], bevel=0.008)
    # Mast with beacon, and a small radiator.
    post('Mast', (0.22, 0.18, 0.3), (0.22, 0.18, 0.85), 0.012)
    link(sphere('Beacon', 0.03, (0.22, 0.18, 0.87), 10, 6), M['red'])
    link(box('Dish', (0.08, 0.01, 0.08), (0.22, 0.17, 0.72)), M['white'])
    blk('Rad', 0.02, 0.3, 0.2, x=-0.4, y=0.1, z=0.02, m=M['radiator'])


def b_habitat():
    slab('Slab', 0.95, 0.6)
    hcyl('Hull', 0.2, 0.62, z=0.24, axis='X', sides=20, m=M['white'], bevel=0.004)
    for s in (-1, 1):
        dome(f'Cap{s}', 0.2, x=s * 0.31, z=0.24, m=M['white'], squash=1.0).rotation_euler = (0, s * math.pi / 2, 0)
    # Regolith berm piled on both long sides for shielding.
    for s in (-1, 1):
        o = box(f'Berm{s}', (0.78, 0.18, 0.26), (0, s * 0.2, 0.13))
        link(o, M['regolith'], bevel=0.05, segments=3)
    for k in range(5):
        light(f'Win{k}', -0.24 + k * 0.12, -0.2, 0.34, M['warm'], 0.025)
    for s in (-1, 1):
        blk(f'Saddle{s}', 0.05, 0.36, 0.06, x=s * 0.22, z=0.02, m=M['dark'])
    blk('Lock', 0.1, 0.1, 0.16, x=0.46, z=0.02, m=M['grey'], bevel=0.008)


def b_berm():
    o = sphere('Mound', 0.46, (0, 0, 0), 24, 12)
    o.scale = (1, 0.85, 0.5)
    link(o, M['regolith'], smooth_angle=80)
    # Portal and vents.
    blk('Portal', 0.16, 0.12, 0.14, y=-0.38, m=M['dark'], bevel=0.01)
    blk('PortalFrame', 0.2, 0.03, 0.17, y=-0.44, m=M['grey'], bevel=0.005)
    light('PortalLight', 0, -0.46, 0.18, M['warm'])
    for k, (x, y) in enumerate([(0.15, 0.1), (-0.12, 0.15)]):
        vcyl(f'Vent{k}', 0.025, 0.12, x, y, 0.2, 10, m=M['grey'])


def b_solar():
    for r in range(3):
        for c in range(4):
            x, y = -0.33 + c * 0.22, -0.3 + r * 0.3
            p = box(f'Panel{r}{c}', (0.2, 0.24, 0.008), (x, y, 0.1))
            p.rotation_euler = (-0.35, 0, 0)
            link(p, M['panel'], bevel=0.002)
            post(f'Post{r}{c}', (x, y + 0.03, 0), (x, y + 0.03, 0.09), 0.006)
    blk('Inverter', 0.1, 0.08, 0.08, x=0.44, y=0.42, m=M['grey'], bevel=0.006)


def b_reactor():
    slab('Slab', 0.6, 0.6)
    vcyl('Vessel', 0.14, 0.28, sides=20, m=M['grey'], bevel=0.006)
    vcyl('Cap', 0.12, 0.05, z=0.28, sides=20, m=M['dark'], bevel=0.004)
    vcyl('Core', 0.06, 0.02, z=0.33, sides=20, m=M['reactor'])
    link(lathe('Berm', [(0.15, 0), (0.26, 0), (0.15, 0.16)], 24), M['regolith'], smooth_angle=80)
    for i in range(6):
        a = i / 6 * math.tau
        fin = box(f'Fin{i}', (0.3, 0.012, 0.36), (0.36 * math.cos(a), 0.36 * math.sin(a), 0.22))
        fin.rotation_euler = (0, 0, a)
        link(fin, M['radiator'], bevel=0.003)
        post(f'Pipe{i}', (0.14 * math.cos(a), 0.14 * math.sin(a), 0.2), (0.22 * math.cos(a), 0.22 * math.sin(a), 0.2), 0.012, M['dark'])
    for i in range(8):
        a = i / 8 * math.tau + 0.2
        post(f'Fence{i}', (0.48 * math.cos(a), 0.48 * math.sin(a), 0), (0.48 * math.cos(a), 0.48 * math.sin(a), 0.07), 0.006, M['decal'])


def b_rectenna():
    for k in range(9):
        y = -0.4 + k * 0.1
        blk(f'Row{k}', 0.86, 0.012, 0.01, y=y, z=0.05, m=M['truss'])
        for x in (-0.4, 0, 0.4):
            post(f'P{k}{x}', (x, y, 0), (x, y, 0.05), 0.004)
    for k in range(9):
        x = -0.4 + k * 0.1
        blk(f'Col{k}', 0.01, 0.82, 0.006, x=x, z=0.056, m=M['truss'])
    post('Mast', (0, 0, 0), (0, 0, 0.32), 0.014)
    blk('Rx', 0.08, 0.08, 0.05, z=0.32, m=M['foil'], bevel=0.005)
    link(sphere('Beacon', 0.015, (0, 0, 0.39), 8, 6), M['red'])


def b_icemine():
    slab('Slab', 0.7, 0.6)
    blk('Body', 0.36, 0.24, 0.18, x=-0.05, m=M['grey'], bevel=0.01)
    blk('Cab', 0.12, 0.12, 0.1, x=-0.15, y=-0.08, z=0.18, m=M['white'], bevel=0.008)
    light('CabWin', -0.15, -0.141, 0.23, M['cool'], 0.02)
    # Drill boom angled into the ground, with a hopper and a heated tank.
    post('Boom', (0.08, 0, 0.18), (0.36, 0, 0.62), 0.025, M['decal'], 8)
    post('Drill', (0.36, 0, 0.62), (0.36, 0, 0.0), 0.02, M['dark'], 8)
    blk('Head', 0.08, 0.08, 0.08, x=0.36, z=0.58, m=M['dark'], bevel=0.006)
    vcyl('Hopper', 0.08, 0.1, 0.25, -0.2, 0.0, 12, r2=0.11, m=M['grey'])
    vcyl('Tank', 0.11, 0.24, -0.28, 0.22, 0.0, 16, m=M['white'], bevel=0.006)
    link(lathe('TankTop', [(0.11, 0.24), (0.05, 0.29), (0, 0.29)], 16), M['white']).location = (-0.28, 0.22, 0)
    post('Feed', (-0.1, 0.1, 0.12), (-0.22, 0.2, 0.2), 0.015)


def b_atmo():
    slab('Slab', 0.7, 0.6)
    blk('Body', 0.46, 0.32, 0.26, m=M['grey'], bevel=0.012)
    for k in range(3):
        x = -0.15 + k * 0.15
        vcyl(f'Intake{k}', 0.045, 0.24, x, 0.06, 0.26, 12, m=M['white'], bevel=0.004)
        vcyl(f'Cowl{k}', 0.06, 0.03, x, 0.06, 0.5, 12, m=M['dark'])
    for k in range(6):
        blk(f'HX{k}', 0.012, 0.2, 0.18, x=0.26 + k * 0.03, z=0.02, m=M['radiator'])
    blk('Door', 0.1, 0.01, 0.14, y=-0.165, m=M['dark'])
    light('L1', 0.16, -0.165, 0.2, M['warm'])


def b_greenhouse():
    slab('Slab', 0.96, 0.66)
    import bmesh as _b
    # Arched glass vault: half cylinder along X.
    bm = _b.new()
    segs, L, R = 16, 0.84, 0.28
    rows = []
    for xi in (-L / 2, L / 2):
        ring = []
        for i in range(segs + 1):
            a = math.pi * i / segs
            ring.append(bm.verts.new((xi, R * math.cos(a), R * math.sin(a) + 0.02)))
        rows.append(ring)
    for i in range(segs):
        bm.faces.new((rows[0][i], rows[0][i + 1], rows[1][i + 1], rows[1][i]))
    for ring in rows:
        bm.faces.new(ring)
    _b.ops.recalc_face_normals(bm, faces=bm.faces)
    link(mesh_obj('Glass', bm), M['glass'], smooth_angle=20)
    for k in range(7):
        x = -L / 2 + k * L / 6
        rib = lathe(f'Rib{k}', [(R + 0.004, -0.008), (R + 0.004, 0.008), (R - 0.004, 0.008), (R - 0.004, -0.008)], 16, cap_top=False, cap_bottom=False)
        rib.rotation_euler = (0, math.pi / 2, 0)
        rib.location = (x, 0, 0.02)
        link(rib, M['white'])
    blk('Footing', L + 0.04, 0.62, 0.03, m=M['grey'])
    blk('EndLock', 0.08, 0.14, 0.16, x=L / 2 + 0.04, z=0.02, m=M['white'], bevel=0.006)


def b_sabatier():
    slab('Slab', 0.9, 0.7)
    for s in (-1, 1):
        link(sphere(f'Sphere{s}', 0.15, (s * 0.22, 0.12, 0.2), 16, 10), M['white'])
        for k in range(4):
            a = k / 4 * math.tau + math.pi / 4
            post(f'Leg{s}{k}', (s * 0.22 + 0.11 * math.cos(a), 0.12 + 0.11 * math.sin(a), 0), (s * 0.22 + 0.1 * math.cos(a), 0.12 + 0.1 * math.sin(a), 0.16), 0.01)
    blk('Reactor', 0.28, 0.2, 0.22, y=-0.22, m=M['grey'], bevel=0.01)
    vcyl('Column', 0.05, 0.5, 0.0, -0.2, 0.22, 12, m=M['white'])
    post('Flare', (0.36, -0.3, 0), (0.36, -0.3, 0.7), 0.012, M['dark'])
    light('FlareTip', 0.36, -0.3, 0.71, M['warm'], 0.02)
    for s in (-1, 1):
        post(f'Pipe{s}', (s * 0.08, -0.15, 0.14), (s * 0.18, 0.05, 0.14), 0.014, M['dark'])
    blk('Stripe', 0.29, 0.005, 0.03, y=-0.323, z=0.16, m=M['decal'])


def b_mine():
    link(lathe('Pit', [(0.0, -0.08), (0.12, -0.08), (0.18, -0.04), (0.26, -0.04), (0.32, 0.0), (0.42, 0.0), (0.44, 0.015), (0.0, 0.015)], 24, cap_bottom=False), M['slab'], smooth_angle=10)
    lattice_tower('Head', 0.14, 0.6, x=0.34, y=0.34)
    blk('HeadTop', 0.1, 0.1, 0.05, x=0.34, y=0.34, z=0.6, m=M['dark'])
    blk('Crusher', 0.3, 0.2, 0.22, x=-0.32, y=0.32, m=M['dark'], bevel=0.01)
    vcyl('Furnace', 0.09, 0.3, -0.34, -0.3, 0.0, 14, m=M['grey'])
    vcyl('Stack', 0.03, 0.3, -0.34, -0.3, 0.3, 10, m=M['dark'])
    light('Melt', -0.34, -0.395, 0.1, M['warm'], 0.03)
    post('Conveyor', (-0.2, 0.3, 0.2), (0.25, 0.3, 0.45), 0.018, M['decal'], 6)


def b_chem():
    slab('Slab', 0.9, 0.7)
    blk('Plant', 0.42, 0.3, 0.22, x=-0.1, y=-0.12, m=M['grey'], bevel=0.01)
    for k, h in enumerate((0.55, 0.45, 0.38)):
        vcyl(f'Column{k}', 0.05 - k * 0.006, h, 0.2 + k * 0.09, -0.15, 0.0, 12, m=M['white'], bevel=0.003)
        for z in (0.15, 0.3):
            if z < h:
                vcyl(f'Ring{k}{z}', 0.055 - k * 0.006, 0.01, 0.2 + k * 0.09, -0.15, z, 12, m=M['dark'])
    for k in range(3):
        hcyl(f'Tank{k}', 0.06, 0.3, x=-0.25 + k * 0.15, y=0.25, z=0.08, axis='Y', m=M['white'], bevel=0.004)
    blk('Rack', 0.8, 0.03, 0.02, y=0.06, z=0.18, m=M['dark'])
    for k in range(5):
        post(f'RackPost{k}', (-0.4 + k * 0.2, 0.06, 0), (-0.4 + k * 0.2, 0.06, 0.18), 0.008)
    light('L', -0.1, -0.272, 0.16, M['warm'])


def b_fab():
    slab('Slab', 0.96, 0.7)
    blk('Hall', 0.76, 0.5, 0.26, m=M['white'], bevel=0.01)
    for k in range(4):
        r = box(f'Roof{k}', (0.19, 0.5, 0.06), (-0.285 + k * 0.19, 0, 0.29))
        r.rotation_euler = (0, 0.3, 0)
        link(r, M['grey'], bevel=0.004)
        blk(f'Clere{k}', 0.01, 0.48, 0.05, x=-0.2 + k * 0.19, z=0.26, m=M['warmGlass'])
    blk('Door', 0.32, 0.01, 0.2, y=-0.255, m=M['warmGlass'])
    blk('DoorFrame', 0.36, 0.02, 0.02, y=-0.26, z=0.2, m=M['dark'])
    # Outdoor gantry crane over a laydown area.
    for s in (-1, 1):
        post(f'Gantry{s}', (s * 0.3, -0.42, 0), (s * 0.3, -0.42, 0.22), 0.012, M['decal'])
    blk('GantryBeam', 0.64, 0.03, 0.03, y=-0.42, z=0.22, m=M['decal'])
    blk('Crate', 0.12, 0.08, 0.06, x=0.1, y=-0.42, m=M['grey'])
    blk('Stripe', 0.77, 0.005, 0.02, y=-0.252, z=0.235, m=M['decal'])


def b_pad():
    link(lathe('Pad', [(0.0, 0.0), (0.48, 0.0), (0.46, 0.025), (0.0, 0.025)], 32), M['slab'])
    link(lathe('Ring', [(0.36, 0.025), (0.4, 0.025), (0.4, 0.028), (0.36, 0.028)], 32, cap_top=False, cap_bottom=False), M['decal'])
    link(lathe('Blast', [(0.48, 0.0), (0.5, 0.0), (0.5, 0.05), (0.48, 0.05), (0.48, 0.0)], 32, cap_top=False, cap_bottom=False), M['regolith'])
    for i in range(12):
        a = i / 12 * math.tau
        light(f'Edge{i}', 0.44 * math.cos(a), 0.44 * math.sin(a), 0.035, M['cool'], 0.02)
    for s in (-1, 1):
        blk(f'Mark{s}', 0.03, 0.2, 0.004, x=s * 0.08, z=0.025, m=M['white'])
    blk('MarkBar', 0.16, 0.03, 0.004, z=0.025, m=M['white'])


def b_commtower():
    slab('Slab', 0.4, 0.4)
    lattice_tower('Tower', 0.18, 0.9)
    blk('Hut', 0.16, 0.12, 0.1, x=0.22, y=-0.2, m=M['white'], bevel=0.006)
    dish = lathe('Dish', [(0.0, 0.0), (0.06, 0.01), (0.12, 0.04)], 20, cap_top=False, cap_bottom=False)
    dish.modifiers.new('Solidify', 'SOLIDIFY').thickness = 0.006
    dish.location = (0.0, -0.07, 0.7)
    dish.rotation_euler = (math.radians(70), 0, 0)
    link(dish, M['white'])
    post('Whip', (0, 0, 0.9), (0, 0, 1.15), 0.005)
    link(sphere('Beacon', 0.02, (0, 0, 1.16), 8, 6), M['red'])


def b_gestation():
    slab('Slab', 0.8, 0.8)
    vcyl('Base', 0.32, 0.08, sides=24, m=M['white'], bevel=0.006)
    dome('Dome', 0.3, z=0.08, m=M['warmGlass'], squash=0.8)
    for i in range(8):
        a = i / 8 * math.tau
        rib = strut(f'Rib{i}', (0.3 * math.cos(a), 0.3 * math.sin(a), 0.08), (0, 0, 0.32), 0.008, 6)
        link(rib, M['white'])
    hcyl('Lock', 0.07, 0.18, y=-0.36, z=0.09, axis='Y', m=M['white'], bevel=0.004)
    sandbag_ring('Bags', 0.34, 0.05)


def b_pfc():
    slab('Slab', 0.8, 0.6)
    blk('Plant', 0.6, 0.3, 0.3, y=0.1, m=M['grey'], bevel=0.012)
    for k in range(3):
        x = -0.2 + k * 0.2
        vcyl(f'Stack{k}', 0.08, 1.2, x, -0.15, 0.0, 14, r2=0.06, m=M['white'], bevel=0.004)
        vcyl(f'Band{k}', 0.075, 0.03, x, -0.15, 1.0, 14, m=M['decal'])
    light('L', 0.25, -0.052, 0.2, M['warm'])


def b_deepdrill():
    slab('Slab', 0.8, 0.8)
    lattice_tower('Derrick', 0.26, 0.95, bays=7)
    blk('Floor', 0.34, 0.34, 0.08, m=M['dark'], bevel=0.006)
    blk('Crown', 0.1, 0.1, 0.05, z=0.95, m=M['decal'])
    for k in range(4):
        hcyl(f'Pipe{k}', 0.014, 0.4, x=0.3, y=-0.2 + k * 0.035, z=0.02 + 0.014, axis='X', m=M['grey'], sides=8)
    blk('Mud', 0.22, 0.14, 0.12, x=-0.28, y=0.28, m=M['grey'], bevel=0.006)
    blk('Doghouse', 0.14, 0.12, 0.1, x=0.26, y=0.28, m=M['white'], bevel=0.006)
    light('Lamp', 0, 0, 0.98, M['red'], 0.02)


def b_depot():
    link(lathe('Pad', [(0.0, 0.0), (0.2, 0.0), (0.2, 0.015), (0.0, 0.015)], 24), M['slab']).location = (0.25, -0.22, 0)
    blk('Warehouse', 0.5, 0.36, 0.22, x=-0.18, y=0.2, m=M['white'], bevel=0.01)
    blk('Bay', 0.36, 0.01, 0.16, x=-0.18, y=0.015, m=M['dark'])
    cols = [M['decal'], M['grey'], M['white'], M['decal'], M['grey']]
    for k in range(5):
        blk(f'Box{k}', 0.12, 0.08, 0.07, x=0.3 - (k % 2) * 0.13, y=0.18 + (k // 2) * 0.09, z=0.0 if k < 4 else 0.07, m=cols[k], bevel=0.004)
    light('L', -0.18, 0.01, 0.2, M['warm'])
    post('Mast', (-0.42, -0.36, 0), (-0.42, -0.36, 0.4), 0.008)
    light('MastL', -0.42, -0.36, 0.41, M['cool'], 0.02)


def b_lab():
    slab('Slab', 0.8, 0.7)
    hcyl('Module', 0.15, 0.5, x=-0.08, y=0.08, z=0.17, axis='X', sides=20, m=M['white'], bevel=0.004)
    for s in (-1, 1):
        dome(f'Cap{s}', 0.15, x=-0.08 + s * 0.25, y=0.08, z=0.17, m=M['white']).rotation_euler = (0, s * math.pi / 2, 0)
    for k in range(4):
        light(f'Win{k}', -0.26 + k * 0.12, -0.07, 0.22, M['cool'], 0.02)
    dome('Obs', 0.12, x=0.3, y=-0.22, m=M['radiator'])
    post('Met', (0.32, 0.3, 0), (0.32, 0.3, 0.5), 0.008)
    blk('MetBox', 0.06, 0.03, 0.04, x=0.32, y=0.3, z=0.46, m=M['foil'])
    for s in (-1, 1):
        blk(f'Saddle{s}', 0.04, 0.26, 0.05, x=-0.08 + s * 0.15, y=0.08, m=M['dark'])


def b_robotworks():
    slab('Slab', 0.96, 0.75)
    blk('Hall', 0.7, 0.44, 0.24, y=0.1, m=M['grey'], bevel=0.01)
    blk('RoofLight', 0.6, 0.06, 0.01, y=0.1, z=0.24, m=M['cool'])
    blk('Door', 0.3, 0.01, 0.18, y=-0.125, m=M['warmGlass'])
    # Test yard with two rovers and a manipulator arm.
    for k in range(2):
        x = -0.25 + k * 0.25
        blk(f'Rover{k}', 0.1, 0.07, 0.04, x=x, y=-0.3, z=0.02, m=M['white'], bevel=0.008)
        for s in (-1, 1):
            for t in (-1, 1):
                hcyl(f'W{k}{s}{t}', 0.018, 0.012, x=x + s * 0.035, y=-0.3 + t * 0.042, z=0.018, axis='Y', m=M['dark'], sides=8)
    post('ArmA', (0.32, -0.3, 0), (0.32, -0.3, 0.16), 0.014, M['decal'])
    post('ArmB', (0.32, -0.3, 0.16), (0.22, -0.3, 0.22), 0.011, M['decal'])
    post('ArmC', (0.22, -0.3, 0.22), (0.18, -0.3, 0.12), 0.008, M['dark'])


def b_cleanroom():
    slab('Slab', 0.9, 0.7)
    blk('Box', 0.66, 0.48, 0.26, m=M['white'], bevel=0.008)
    for k in range(3):
        blk(f'AHU{k}', 0.14, 0.12, 0.08, x=-0.2 + k * 0.2, y=0.08, z=0.26, m=M['grey'], bevel=0.006)
        vcyl(f'Fan{k}', 0.04, 0.012, -0.2 + k * 0.2, 0.08, 0.34, 12, m=M['dark'])
    blk('Airshower', 0.12, 0.12, 0.18, x=0.2, y=-0.3, m=M['white'], bevel=0.006)
    blk('Strip', 0.5, 0.006, 0.02, x=-0.06, y=-0.243, z=0.18, m=M['cool'])


def b_launchpad():
    link(lathe('Pad', [(0.0, 0.0), (0.48, 0.0), (0.46, 0.03), (0.0, 0.03)], 32), M['slab'])
    blk('Trench', 0.12, 0.5, 0.032, y=0.2, m=M['seam'])
    blk('Mount', 0.24, 0.24, 0.06, z=0.03, m=M['dark'], bevel=0.008)
    lattice_tower('Tower', 0.14, 1.0, x=-0.3, y=0.0, bays=7)
    for k, z in enumerate((0.45, 0.75)):
        post(f'Arm{k}', (-0.27, 0.0, z), (-0.1, 0.0, z), 0.012, M['decal'])
    for s in (-1, 1):
        link(sphere(f'Prop{s}', 0.08, (0.32, s * 0.3, 0.1), 14, 8), M['white'])
    link(sphere('Beacon', 0.02, (-0.3, 0, 1.02), 8, 6), M['red'])


def b_massdriver():
    # A long electromagnetic launch rail climbing out of the footprint.
    n = 10
    for k in range(n + 1):
        t = k / n
        x = -0.45 + t * 1.2
        z = 0.03 + t * t * 0.55
        if k < n:
            t2 = (k + 1) / n
            x2, z2 = -0.45 + t2 * 1.2, 0.03 + t2 * t2 * 0.55
            for s in (-1, 1):
                post(f'Rail{k}{s}', (x, s * 0.04, z), (x2, s * 0.04, z2), 0.008, M['truss'])
            ring = lathe(f'Coil{k}', [(0.06, -0.012), (0.06, 0.012), (0.045, 0.012), (0.045, -0.012)], 12, cap_top=False, cap_bottom=False)
            ring.rotation_euler = (0, math.pi / 2 - math.atan2(z2 - z, x2 - x), 0)
            ring.location = ((x + x2) / 2, 0, (z + z2) / 2 + 0.03)
            link(ring, M['foil'])
        post(f'Pier{k}', (x, 0, 0), (x, 0, z), 0.012, M['grey'])
    blk('Capacitors', 0.24, 0.18, 0.12, x=-0.3, y=0.3, m=M['dark'], bevel=0.008)
    blk('Loader', 0.16, 0.16, 0.1, x=-0.45, m=M['white'], bevel=0.006)


BUILDINGS = {
    'outpost': b_outpost, 'habitat': b_habitat, 'berm': b_berm, 'solar': b_solar, 'reactor': b_reactor,
    'rectenna': b_rectenna, 'icemine': b_icemine, 'atmo': b_atmo, 'greenhouse': b_greenhouse,
    'sabatier': b_sabatier, 'mine': b_mine, 'chem': b_chem, 'fab': b_fab, 'pad': b_pad,
    'commtower': b_commtower, 'gestation': b_gestation, 'pfc': b_pfc, 'deepdrill': b_deepdrill,
    'depot': b_depot, 'lab': b_lab, 'robotworks': b_robotworks, 'cleanroom': b_cleanroom,
    'launchpad': b_launchpad, 'massdriver': b_massdriver,
}


def build_crane():
    start = len(PARTS)
    lattice_tower('Mast', 0.06, 0.9, bays=8, r=0.005)
    blk('Base', 0.12, 0.12, 0.03, m=M['slab'])
    mast = join(PARTS[start:], 'CraneMast')
    start = len(PARTS)
    blk('Slew', 0.05, 0.05, 0.03, z=0.0, m=M['decal'])
    blk('Jib', 0.6, 0.025, 0.025, x=0.22, z=0.03, m=M['decal'])
    blk('Counter', 0.2, 0.025, 0.02, x=-0.16, z=0.03, m=M['decal'])
    blk('Weight', 0.06, 0.05, 0.05, x=-0.22, z=0.0, m=M['slab'])
    blk('CabC', 0.04, 0.04, 0.035, x=0.0, y=-0.04, z=0.0, m=M['white'])
    post('Hook', (0.35, 0, 0.03), (0.35, 0, -0.25), 0.002, M['dark'], 4)
    light('Tip', 0.52, 0, 0.065, M['red'], 0.015)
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
    export_glb(objs + [mast, jib], 'buildings.glb')
    if not DO_RENDER:
        return
    # Contact sheet: 6 x 4 on a regolith plain, crane on site.
    for i, o in enumerate(objs):
        o.location = ((i % 6) * 1.35, -(i // 6) * 1.35, 0)
    mast.location = (6.3, 0.5, 0)
    jib.location = (6.3, 0.5, 0.9)
    setup_render()
    camera((3.4, -9.6, 6.6), (3.4, -2.0, 0.1), lens=40)
    render('buildings_sheet', res=(2000, 1300))
    camera((-1.6, -2.4, 1.6), (0.7, 0.0, 0.15), lens=40)
    render('buildings_closeup', res=(1600, 1000))


if __name__ == '__main__':
    main()
