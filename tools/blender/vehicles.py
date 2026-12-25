"""
Orbital Dawn: haul traffic between an outpost and its hinterland.

Run headless (from the repo root):

    "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --factory-startup --python tools/blender/vehicles.py

Outputs:
    src/models/vehicles.glb.gz   root meshes:
                                   Hauler        six-wheeled driverless truck, bare deck
                                   LoadTank      its loads: water / liquids,
                                   LoadHopper    an ore tub (empty),
                                   LoadOre       the ore heaped in it,
                                   LoadPods      strapped cargo pods
                                   CargoDrone    eight-rotor cargo flyer, for thick air (blades not included)
                                   DroneBlades   one two-bladed rotor, hub at the origin, turning about three.js Y
    docs/models/vehicles.png     preview render

Model contract: as crew.py. Sizes in metres (the truck is about 7.6 m long),
base at y = 0, front toward +Z (Blender -Y). Loads share the truck's origin.
"""

import math
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from common import *  # noqa: E402,F403
import crew as C  # noqa: E402
from crew import M, disc, limb, slabby  # noqa: E402
from livery import plan, stencil  # noqa: E402

DECK = 1.42
WHEEL_R = 0.64
AXLES = (-2.55, 0.55, 2.35)


def make_materials():
    C.make_materials()
    M['ore'] = mat('Regolith', srgb(0x6b4f3e), rough=0.95)
    M['ink'] = mat('Seam', srgb(0x1d1f22), metal=0.1, rough=0.7)
    M['quilt'] = mat('Quilt', srgb(0xe2dfd7), rough=0.9)


def hauler():
    J, S, W = M['joint'], M['steel'], M['wheel']
    for y in AXLES:
        for sx in (-1, 1):
            x = sx * 1.32
            # Airless metal wheel: a wide woven tyre with grousers on sprung spokes.
            prof = [(0.60, -0.27), (0.635, -0.20), (0.645, 0.0), (0.635, 0.20), (0.60, 0.27), (0.56, 0.25), (0.585, 0.0), (0.56, -0.25)]
            o = lathe('Tyre', prof + prof[:1], 22, cap_top=False, cap_bottom=False)
            o.matrix_basis = Matrix.Translation((x, y, WHEEL_R)) @ Matrix.Rotation(math.pi / 2, 4, 'Y')
            link(o, W, smooth_angle=40)
            for g in range(18):
                a = g / 18 * math.tau
                link(box('Grouser', (0.50, 0.035, 0.030), (x, y + 0.645 * math.sin(a), WHEEL_R + 0.645 * math.cos(a)), (-a, 0, 0)), W)
            for g in range(6):
                a = g / 6 * math.tau
                limb('Spoke', (x + sx * 0.08, y + 0.18 * math.sin(a), WHEEL_R + 0.18 * math.cos(a)), (x + sx * 0.08, y + 0.585 * math.sin(a + 0.2), WHEEL_R + 0.585 * math.cos(a + 0.2)), [(0.035, 0), (0.035, 1)], S, 5)
            disc('Hub', 0.21, 0.32, (x + sx * 0.05, y, WHEEL_R), (1, 0, 0), M['body'], 16, 0.02)
            disc('HubCap', 0.10, 0.40, (x + sx * 0.05, y, WHEEL_R), (1, 0, 0), M['stripe'], 10)
            limb('Arm', (sx * 0.55, y + 0.55, 1.05), (sx * 0.98, y, WHEEL_R), [(0.10, 0), (0.08, 1)], S, 8)
            slabby('Guard', (0.60, 1.10, 0.05), (x, y, 1.345), J, 0.02, seg=1)
    # Ladder frame, battery boxes and the hot drive radiator between the axles.
    for sx in (-1, 1):
        link(box('Rail', (0.16, 6.9, 0.26), (sx * 0.52, 0.12, 1.10)), J, bevel=0.02)
        slabby('Battery', (0.52, 1.45, 0.60), (sx * 0.98, -1.02, 1.00), M['foil'], 0.04, seg=1)
        link(box('BatteryLid', (0.55, 1.30, 0.05), (sx * 0.98, -1.02, 1.32)), M['body'], bevel=0.01)
        for k in range(3):
            link(box('Latch', (0.03, 0.10, 0.12), (sx * 1.25, -1.45 + k * 0.43, 1.12)), S)
    for y in (-3.0, -1.7, -0.2, 1.4, 3.4):
        link(box('Cross', (1.0, 0.14, 0.18), (0, y, 1.10)), J)
    link(box('Deck', (2.35, 4.75, 0.07), (0, 1.15, DECK - 0.035)), J, bevel=0.01)
    link(box('DeckEdge', (2.41, 4.81, 0.05), (0, 1.15, DECK - 0.06)), M['stripe'])
    # Driverless front: a white cover over the electronics, wrapped by a dark sensor band, on a quilted base.
    slabby('CabBase', (2.02, 1.10, 0.30), (0, -3.10, 1.30), M['quilt'], 0.05, seg=1)
    slabby('Cab', (2.14, 1.22, 0.42), (0, -3.10, 1.62), M['body'], 0.07)
    slabby('Glass', (2.06, 1.16, 0.36), (0, -3.08, 1.97), M['screen'], 0.03, top=(0.94, 0.86), seg=1)
    slabby('CabTop', (2.02, 1.12, 0.26), (0, -3.05, 2.23), M['body'], 0.08, top=(0.90, 0.82))
    link(box('CabStripe', (2.16, 1.24, 0.08), (0, -3.10, 1.50)), M['stripe'], bevel=0.02)
    for sx in (-1, 1):
        with placed(matrix=facing((sx * 1.072, -3.10, 1.68), (sx, 0, 0))):
            stencil('07', 0.20, M['ink'])
    slabby('Bumper', (2.45, 0.22, 0.34), (0, -3.80, 0.98), J, 0.04, seg=1)
    for sx in (-1, 1):
        link(box('LampRim', (0.46, 0.08, 0.24), (sx * 0.78, -3.72, 1.68)), J, bevel=0.02)
        link(box('Lamp', (0.38, 0.05, 0.16), (sx * 0.78, -3.76, 1.68)), M['lamp'], bevel=0.01)
        link(box('RoofLamp', (0.26, 0.07, 0.10), (sx * 0.42, -3.40, 2.36)), M['lamp'])
        link(box('Tail', (0.24, 0.05, 0.10), (sx * 0.95, 3.60, 1.16)), M['beacon'])
        limb('Whip', (sx * 0.80, -2.75, 2.2), (sx * 0.86, -2.62, 3.55), [(0.022, 0), (0.008, 1)], J, 5)
    # Radar drum, camera mast, amber beacon.
    disc('Radar', 0.20, 0.17, (0, -3.10, 2.36), (0, 0, 1), J, 18, 0.02)
    disc('RadarCap', 0.16, 0.06, (0, -3.10, 2.47), (0, 0, 1), M['shell'], 16, 0.01)
    limb('Mast', (0.55, -2.80, 2.2), (0.55, -2.80, 2.95), [(0.05, 0), (0.04, 1)], S, 8)
    slabby('MastHead', (0.36, 0.18, 0.18), (0.55, -2.84, 3.02), M['body'], 0.03, seg=1)
    link(box('MastEye', (0.24, 0.03, 0.08), (0.55, -2.94, 3.02)), M['eye'])
    link(sphere('Beacon', 0.085, (-0.55, -2.90, 2.36), 10, 6), M['beacon'])
    # Heat radiator behind the cab.
    for k in range(6):
        link(box('Fin', (1.70, 0.035, 0.78), (0, -2.38 + k * 0.10, 1.84)), M['shell'] if k in (0, 5) else S)


def load_tank():
    r, z = 0.98, DECK + 1.10
    prof = [(0.05, -2.24), (0.55, -2.18), (0.86, -2.04), (r, -1.80), (r, 1.80), (0.86, 2.04), (0.55, 2.18), (0.05, 2.24)]
    o = lathe('Tank', prof, 28)
    o.matrix_basis = Matrix.Translation((0, 1.15, z)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
    link(o, M['shell'], smooth_angle=50)
    for y in (-1.7, -0.6, 0.6, 1.7):
        o = lathe('Girth', [(r, -0.05), (r + 0.03, -0.03), (r + 0.03, 0.03), (r, 0.05)], 28, cap_top=False, cap_bottom=False)
        o.matrix_basis = Matrix.Translation((0, 1.15 + y, z)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
        link(o, M['blue'] if abs(y) < 1 else M['steel'])
    for sx in (-1, 1):
        with placed(matrix=facing((sx * r, 1.15, z), (sx, 0, 0))):
            stencil('FLUID', 0.42, M['ink'], at=(0, -0.012, 0))
    for y in (-1.35, 1.35):
        link(box('Saddle', (1.75, 0.22, 0.55), (0, 1.15 + y, DECK + 0.24)), M['joint'], bevel=0.02)
    link(box('Walk', (0.46, 3.3, 0.05), (0, 1.15, z + r + 0.05)), M['joint'])
    for y in (-0.8, 0.5):
        disc('Manway', 0.24, 0.16, (0, 1.15 + y, z + r + 0.12), (0, 0, 1), M['steel'], 16, 0.02)
    limb('Pipe', (0.75, 3.30, DECK + 0.35), (0.75, 3.30, z), [(0.07, 0), (0.07, 1)], M['steel'], 8)
    disc('Coupling', 0.14, 0.22, (0.75, 3.40, DECK + 0.45), (0, 1, 0), M['red'], 12)


def tub_wall(a, b, c, d, m):
    """A slab wall through four corners, 6 cm thick outward."""
    bm = bmesh.new()
    n = (Vector(b) - Vector(a)).cross(Vector(d) - Vector(a)).normalized() * 0.06
    lo = [bm.verts.new(p) for p in (a, b, c, d)]
    hi = [bm.verts.new(Vector(p) + n) for p in (a, b, c, d)]
    bm.faces.new(lo[::-1])
    bm.faces.new(hi)
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((lo[i], lo[j], hi[j], hi[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    link(mesh_obj('Wall', bm), m)


def load_hopper():
    Y = M['shell']
    z0, z1 = DECK + 0.10, DECK + 1.32
    b = [(-0.78, -0.75, z0), (0.78, -0.75, z0), (0.78, 3.05, z0), (-0.78, 3.05, z0)]
    t = [(-1.30, -1.18, z1), (1.30, -1.18, z1), (1.30, 3.52, z1), (-1.30, 3.52, z1)]
    for i in range(4):
        j = (i + 1) % 4
        tub_wall(b[i], b[j], t[j], t[i], Y)
    link(box('Floor', (1.56, 3.80, 0.08), (0, 1.15, z0)), M['joint'])
    for sx in (-1, 1):
        link(box('Lip', (0.12, 4.86, 0.12), (sx * 1.33, 1.17, z1)), M['yellow'], bevel=0.02)
        for k in (0, 1, 3, 4):
            y = -0.55 + k * 0.86
            limb('Rib', (sx * 0.86, y, z0 + 0.02), (sx * 1.38, y, z1 - 0.05), [(0.055, 0), (0.055, 1)], Y, 4)
        limb('Ram', (sx * 0.62, -0.95, DECK), (sx * 0.72, -1.16, z1 - 0.25), [(0.08, 0), (0.08, 0.55), (0.05, 0.56), (0.05, 1)], M['steel'], 8)
        with placed(matrix=facing((sx * 1.115, 1.17, (z0 + z1) / 2), (sx, 0, -0.42))):
            stencil('ORE', 0.44, M['ink'], at=(0, -0.02, 0))
    for y in (-1.21, 3.55):
        link(box('LipEnd', (2.78, 0.12, 0.12), (0, y, z1)), M['yellow'], bevel=0.02)


def load_ore():
    rnd = random.Random(5)
    nx, ny = 10, 16
    bm = bmesh.new()
    v = {}
    for i in range(nx + 1):
        for j in range(ny + 1):
            u, w = i / nx * 2 - 1, j / ny * 2 - 1
            h = 0.62 * (1 - u * u) * (1 - w ** 4) * (0.85 + 0.15 * math.cos(w * 7)) + rnd.uniform(-0.05, 0.05)
            v[i, j] = bm.verts.new((u * 1.22, 1.17 + w * 2.27, DECK + 1.12 + h))
    for i in range(nx):
        for j in range(ny):
            bm.faces.new((v[i, j], v[i + 1, j], v[i + 1, j + 1], v[i, j + 1]))
    link(mesh_obj('Heap', bm), M['ore'], smooth_angle=25)
    for _ in range(26):
        u, w = rnd.uniform(-0.75, 0.75), rnd.uniform(-0.8, 0.8)
        s = rnd.uniform(0.09, 0.22)
        h = 0.62 * (1 - u * u) * (1 - w ** 4)
        o = sphere('Lump', s, (u * 1.22, 1.17 + w * 2.27, DECK + 1.12 + h), 6, 4)
        o.scale = (1, rnd.uniform(0.7, 1.3), rnd.uniform(0.6, 0.9))
        link(o, M['ore'], smooth_angle=20)


def pod(x, y, z, sx, sy, sz, m, text=None):
    """Sealed cargo case: body and lid either side of a dark belt, corner guards, latches, a stencilled name."""
    J = M['joint']
    slabby('Pod', (sx, sy, sz * 0.60), (x, y, z + sz * 0.30), m, 0.05, seg=1)
    slabby('PodLid', (sx, sy, sz * 0.30), (x, y, z + sz * 0.85), m, 0.06, seg=1, top=(0.95, 0.95))
    link(box('PodBelt', (sx * 0.96, sy * 0.96, sz * 0.12), (x, y, z + sz * 0.65)), J)
    for s in (-1, 1):
        for w in (-1, 1):
            link(box('Guard', (0.20, 0.20, 0.20), (x + s * (sx / 2 - 0.09), y + w * (sy / 2 - 0.09), z + 0.11)), J, bevel=0.02)
            link(box('Latch', (0.05, 0.16, sz * 0.22), (x + s * sx / 2, y + w * sy * 0.27, z + sz * 0.64)), M['steel'])
        if text:
            with placed(matrix=facing((x + s * sx / 2, y, z + sz * 0.33), (s, 0, 0))):
                stencil(text, sz * 0.18, M['ink'], at=(0, -0.004, 0))


def load_pods():
    pod(0, -0.15, DECK, 2.05, 1.75, 1.25, M['shell'], 'CARGO')
    pod(0, 1.65, DECK, 2.05, 1.60, 1.25, M['stripe'], 'PARTS')
    pod(-0.52, 3.02, DECK, 0.95, 0.90, 0.85, M['blue'])
    pod(0.52, 3.02, DECK, 0.95, 0.90, 0.70, M['shell'])
    for y in (-0.6, 0.3, 1.25, 2.05):
        link(box('Strap', (2.18, 0.06, 0.03), (0, y, DECK + 1.27)), M['yellow'])
        for sx in (-1, 1):
            link(box('StrapSide', (0.03, 0.06, 1.26), (sx * 1.09, y, DECK + 0.64)), M['yellow'])


ROTORS = [(sx * 2.7, y, 2.42 + t) for sx in (-1, 1) for y in (-2.1, 2.1) for t in (0.0, 0.42)]


def drone():
    J, S = M['joint'], M['steel']
    slabby('Body', (1.50, 4.30, 0.62), (0, 0, 2.06), M['body'], 0.16, top=(0.72, 0.86))
    slabby('Belly', (1.36, 3.90, 0.30), (0, 0, 1.68), M['quilt'], 0.06, seg=1)
    for sx in (-1, 1):
        with placed(matrix=facing((sx * 0.655, -0.35, 2.06), (sx, 0, 0.34))):
            stencil('LIFT', 0.24, M['ink'], at=(0, -0.012, 0))
    slabby('Nose', (0.95, 0.40, 0.42), (0, -2.20, 1.86), M['screen'], 0.08, seg=1)
    link(box('BodyStripe', (1.53, 0.42, 0.62), (0, 1.35, 1.92)), M['stripe'], bevel=0.06)
    limb('RTG', (0, 2.05, 2.05), (0, 2.90, 2.25), [(0.30, 0), (0.32, 0.1), (0.32, 0.9), (0.22, 1)], J, 14)
    for sx in (-1, 1):
        for y in (-2.1, 2.1):
            limb('Boom', (sx * 0.55, y * 0.55, 2.10), (sx * 2.7, y, 2.30), [(0.10, 0), (0.07, 1)], S, 8)
            limb('Motor', (sx * 2.7, y, 2.12), (sx * 2.7, y, 2.84), [(0.13, 0), (0.13, 0.35), (0.06, 0.4), (0.06, 0.8), (0.10, 0.85), (0.10, 1)], J, 12)
        # Skids.
        limb('Skid', (sx * 0.95, -1.9, 0.08), (sx * 0.95, 1.9, 0.08), [(0.07, 0), (0.07, 1)], J, 8)
        for y in (-1.2, 1.2):
            limb('SkidLeg', (sx * 0.95, y, 0.08), (sx * 0.45, y, 1.65), [(0.05, 0), (0.05, 1)], S, 6)
        link(box('Lamp', (0.20, 0.06, 0.12), (sx * 0.45, -2.22, 2.12)), M['lamp'])
    # Slung cargo pod.
    pod(0, 0, 0.42, 1.25, 2.50, 0.98, M['stripe'], 'CARGO')
    link(sphere('Beacon', 0.09, (0, 0.6, 2.42), 10, 6), M['beacon'])
    limb('Whip', (0.3, 1.0, 2.35), (0.35, 1.1, 3.3), [(0.02, 0), (0.008, 1)], J, 5)


def blades():
    for s in (-1, 1):
        slabby('Blade', (1.72, 0.20, 0.035), (s * 0.90, 0, 0), M['shell'], 0.008, rot=(s * 0.16, 0, 0), seg=1)
        link(box('Tip', (0.16, 0.205, 0.040), (s * 1.70, 0, 0), (s * 0.16, 0, 0)), M['stripe'])
    disc('Hub', 0.13, 0.10, (0, 0, 0), (0, 0, 1), M['joint'], 10)


MODELS = {
    'Hauler': hauler, 'LoadTank': load_tank, 'LoadHopper': load_hopper, 'LoadOre': load_ore, 'LoadPods': load_pods,
    'CargoDrone': drone, 'DroneBlades': blades,
}


def main():
    reset()
    configure(tile=1.6, ao=0.5, ground=True, dust=0.35, split=0.0, wire=0.0)
    make_materials()
    objs = {}
    for name, fn in MODELS.items():
        start = len(PARTS)
        fn()
        objs[name] = join(PARTS[start:], name)
    export_glb(list(objs.values()), 'vehicles.glb')
    if not DO_RENDER:
        return

    def put(name, x, y, z=0.0, rz=-35):
        o = objs[name].copy()
        bpy.context.collection.objects.link(o)
        o.location = (x, y, z)
        o.rotation_euler = (0, 0, math.radians(rz))
        return o
    for o in objs.values():
        o.location = (0, 0, -80)
    for k, loads in enumerate((('LoadTank',), ('LoadHopper', 'LoadOre'), ('LoadPods',))):
        for n in ('Hauler', *loads):
            put(n, k * 6.2 - 9.5, 0)
    d = put('CargoDrone', 9.6, 0.5, 1.5)
    bpy.context.view_layer.update()
    for k, p in enumerate(ROTORS):
        put('DroneBlades', *(d.matrix_world @ Vector(p)), rz=k * 37)
    setup_render()
    camera((-1.5, -24, 9.5), (0, 0, 1.4), lens=42)
    render('vehicles', res=(1800, 900))


if __name__ == '__main__':
    main()
