"""
Orbital Dawn: methalox crew/cargo lander, built from code.

Run headless (from the repo root):

    "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --factory-startup --python tools/blender/lander.py

Optional args after `--`:
    --no-render     export the .glb only
    --samples N     Cycles samples for the previews (default 96)

Outputs:
    src/models/lander.glb          the game model (glTF binary)
    docs/models/lander_*.png       preview renders

Model contract (same as buildLander() in src/render/models.ts):
    base (footpads) at y = 0, up along +Y, height ~= 1 unit, front window faces +Z.
Blender is Z-up / -Y-forward; the glTF exporter converts to three.js Y-up,
so in this file "front" is -Y and "up" is +Z.
"""

import math
import os
import sys

import bpy
import bmesh
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
GLB_OUT = os.path.join(ROOT, 'src', 'models', 'lander.glb')
PREVIEW_DIR = os.path.join(ROOT, 'docs', 'models')

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
DO_RENDER = '--no-render' not in argv
SAMPLES = int(argv[argv.index('--samples') + 1]) if '--samples' in argv else 96


# ── Scene reset ────────────────────────────────────────────────────────────

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for c in (bpy.data.meshes, bpy.data.materials, bpy.data.objects):
        for x in list(c):
            c.remove(x)


# ── Materials (kept few and PBR-plain so they map 1:1 onto MeshStandardMaterial) ──

def mat(name, color, metal=0.0, rough=0.5, emit=None, emit_strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = (*color, 1.0)
    p.inputs['Metallic'].default_value = metal
    p.inputs['Roughness'].default_value = rough
    if emit is not None:
        p.inputs['Emission Color'].default_value = (*emit, 1.0)
        p.inputs['Emission Strength'].default_value = emit_strength
    return m


def srgb(h):
    """Hex sRGB -> linear tuple (Blender colour inputs are linear)."""
    def ch(v):
        v /= 255.0
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return (ch((h >> 16) & 255), ch((h >> 8) & 255), ch(h & 255))


M = {}


def make_materials():
    M['hull'] = mat('Hull', srgb(0xd9dcdf), metal=0.15, rough=0.45)      # white thermal paint
    M['hullDark'] = mat('HullDark', srgb(0x4a4f56), metal=0.6, rough=0.5)  # structure, trusses
    M['seam'] = mat('Seam', srgb(0x23262b), metal=0.4, rough=0.6)         # panel seams, bands
    M['foil'] = mat('Foil', srgb(0xc99a3c), metal=1.0, rough=0.28)        # gold MLI blanket
    M['shield'] = mat('Shield', srgb(0x2a1d16), metal=0.0, rough=0.92)    # charred ablator
    M['engine'] = mat('Engine', srgb(0x8d8780), metal=0.9, rough=0.42)    # niobium bells
    M['window'] = mat('Window', srgb(0x0d1a22), metal=0.2, rough=0.1, emit=srgb(0x9fe8ff), emit_strength=2.5)
    M['warm'] = mat('WarmLight', srgb(0x302010), rough=0.4, emit=srgb(0xffc070), emit_strength=3.0)
    M['red'] = mat('NavRed', srgb(0x300808), rough=0.4, emit=srgb(0xff3030), emit_strength=4.0)
    M['green'] = mat('NavGreen', srgb(0x083010), rough=0.4, emit=srgb(0x30ff60), emit_strength=4.0)
    M['decal'] = mat('Decal', srgb(0xd36a1f), metal=0.1, rough=0.5)        # orange hazard / ID stripe


# ── Mesh helpers ───────────────────────────────────────────────────────────

PARTS = []


def link(obj, material, bevel=0.0, segments=2, smooth_angle=35):
    obj.data.materials.clear()
    obj.data.materials.append(material)
    if bevel > 0:
        b = obj.modifiers.new('Bevel', 'BEVEL')
        b.width = bevel
        b.segments = segments
        b.limit_method = 'ANGLE'
        b.angle_limit = math.radians(30)
        b.harden_normals = False
    for poly in obj.data.polygons:
        poly.use_smooth = True
    # Sharp edges by angle: crisp hard-surface facets, smooth curved parts.
    for e in obj.data.edges:
        e.use_edge_sharp = False
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.edges.ensure_lookup_table()
    lim = math.radians(smooth_angle)
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > lim:
            e.smooth = False
        elif len(e.link_faces) != 2:
            e.smooth = False
    bm.to_mesh(obj.data)
    bm.free()
    PARTS.append(obj)
    return obj


def mesh_obj(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    return obj


def lathe(name, profile, sides, cap_top=True, cap_bottom=True, phase=0.0):
    """Revolve a (radius, z) profile around Z. Polygonal when sides is small."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        ring = []
        for i in range(sides):
            a = phase + i / sides * math.tau
            ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), z)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for i in range(sides):
            j = (i + 1) % sides
            bm.faces.new((a[i], a[j], b[j], b[i]))
    if cap_bottom and profile[0][0] > 0:
        bm.faces.new(list(reversed(rings[0])))
    if cap_top and profile[-1][0] > 0:
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh_obj(name, bm)


def box(name, size, loc, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    obj = mesh_obj(name, bm)
    obj.location = loc
    obj.rotation_euler = rot
    return obj


def cyl(name, r, depth, sides=16, loc=(0, 0, 0), rot=(0, 0, 0), r2=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=sides, radius1=r, radius2=r if r2 is None else r2, depth=depth)
    obj = mesh_obj(name, bm)
    obj.location = loc
    obj.rotation_euler = rot
    return obj


def sphere(name, r, loc, seg=16, rings=10):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=r)
    obj = mesh_obj(name, bm)
    obj.location = loc
    return obj


def strut(name, a, b, r, sides=8):
    """Cylinder from point a to point b."""
    a, b = Vector(a), Vector(b)
    d = b - a
    obj = cyl(name, r, d.length, sides)
    obj.location = (a + b) / 2
    obj.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    return obj


# ── The lander ─────────────────────────────────────────────────────────────
# Height budget (Blender Z): footpads 0 → bells 0.10–0.27 → aeroshell 0.27–0.33
# → propulsion bay 0.33–0.60 → crew cabin 0.60–0.86 → docking ring / mast → ~1.0

OCT = 8
OCT_PHASE = math.pi / 8   # flat faces toward ±X / ±Y (front is -Y)


def apothem(r):
    """Distance to the flat face of an octagon whose corner radius is r."""
    return r * math.cos(math.pi / OCT)


def cabin_r(z):
    """Corner radius of the hull at height z (prop bay + cabin profile)."""
    prof = [(0.335, 0.36), (0.44, 0.36), (0.60, 0.33), (0.74, 0.29), (0.86, 0.20)]
    for (z0, r0), (z1, r1) in zip(prof, prof[1:]):
        if z0 <= z <= z1:
            return r0 + (r1 - r0) * (z - z0) / (z1 - z0)
    return prof[-1][1]


def build_lander():
    # Aeroshell / thrust plate: wide, shallow, charred ablator on the underside.
    link(lathe('Aeroshell', [(0.12, 0.270), (0.40, 0.290), (0.43, 0.315), (0.40, 0.335), (0.0, 0.335)], 48), M['shield'], bevel=0.004)
    # Engine ports cut visually with dark rings on the plate.
    for i in range(3):
        a = i / 3 * math.tau + math.pi / 2
        x, y = 0.13 * math.cos(a), 0.13 * math.sin(a)
        link(cyl(f'Port{i}', 0.055, 0.012, 24, loc=(x, y, 0.268)), M['seam'])
        # Engine bell: thin-walled nozzle, throat up top.
        bell = lathe(f'Bell{i}', [(0.068, 0.105), (0.060, 0.150), (0.045, 0.210), (0.030, 0.245), (0.034, 0.268)], 24, cap_top=False, cap_bottom=False)
        bell.location = (x, y, 0)
        s = bell.modifiers.new('Solidify', 'SOLIDIFY')
        s.thickness = 0.004
        link(bell, M['engine'])
        link(lathe(f'BellLip{i}', [(0.070, 0.102), (0.070, 0.110), (0.066, 0.110)], 24, cap_top=False, cap_bottom=False), M['hullDark']).location = (x, y, 0)

    # Propulsion bay: octagonal frustum, gold MLI on the lower half.
    link(lathe('PropBay', [(0.36, 0.335), (0.36, 0.44), (0.0, 0.44)], OCT, phase=OCT_PHASE), M['foil'], bevel=0.003)
    link(lathe('PropBayUpper', [(0.36, 0.44), (0.33, 0.60), (0.0, 0.60)], OCT, cap_bottom=False, phase=OCT_PHASE), M['hull'], bevel=0.004)
    # Seam bands between sections.
    for z, r in ((0.440, 0.364), (0.600, 0.334)):
        link(lathe(f'Band{z}', [(r, z - 0.006), (r, z + 0.006), (r - 0.02, z + 0.006)], OCT, cap_bottom=False, phase=OCT_PHASE), M['seam'])
    # Radiator panels on the two side faces (edge-on to the bells).
    for side in (-1, 1):
        rx = apothem(cabin_r(0.52)) + 0.012
        rad = box(f'Radiator{side}', (0.006, 0.20, 0.13), (side * rx, 0, 0.52))
        rad.rotation_euler = (0, -side * math.atan2(0.03, 0.16), 0)
        link(rad, M['hull'], bevel=0.002)
        for k in range(5):
            link(box(f'RadRib{side}{k}', (0.004, 0.006, 0.12), (side * (rx + 0.004), -0.08 + k * 0.04, 0.52), rad.rotation_euler), M['seam'])

    # Crew/cargo cabin: tapered octagon, dark window band at the front.
    link(lathe('Cabin', [(0.33, 0.60), (0.29, 0.74), (0.20, 0.86), (0.0, 0.86)], OCT, cap_bottom=False, phase=OCT_PHASE), M['hull'], bevel=0.005)
    # Cockpit windows on the front face (-Y), angled with the cabin slope.
    slope = math.atan2(0.04, 0.14)
    for k, wx in enumerate((-0.07, 0.0, 0.07)):
        w = box(f'Window{k}', (0.055, 0.008, 0.045), (wx, -apothem(cabin_r(0.695)) - 0.002, 0.695), (-slope, 0, 0))
        link(w, M['window'], bevel=0.003)
    # Window frame.
    link(box('WinFrame', (0.22, 0.006, 0.065), (0, -apothem(cabin_r(0.695)) + 0.001, 0.695), (-slope, 0, 0)), M['seam'], bevel=0.002)
    # Side hatch (+X face), with a warm light above it.
    hatch_face = apothem(cabin_r(0.67)) + 0.002
    link(box('Hatch', (0.008, 0.10, 0.12), (hatch_face, 0, 0.67), (0, -slope, 0)), M['hullDark'], bevel=0.004)
    link(box('HatchLight', (0.01, 0.03, 0.008), (apothem(cabin_r(0.745)) + 0.003, 0, 0.745), (0, -slope, 0)), M['warm'])
    # ID stripe around the cabin.
    link(lathe('IDStripe', [(0.322, 0.625), (0.318, 0.640), (0.30, 0.640)], OCT, cap_bottom=False, phase=OCT_PHASE), M['decal'])

    # RCS quads at four corners of the cabin base.
    for i in range(4):
        a = i / 4 * math.tau + math.pi / 4
        cx, cy = 0.305 * math.cos(a), 0.305 * math.sin(a)
        pod = box(f'RCS{i}', (0.05, 0.05, 0.05), (cx, cy, 0.625), (0, 0, a))
        link(pod, M['hullDark'], bevel=0.006)
        for d in (Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, -1, 0)), Vector((0, 0, 1))):
            dw = Matrix.Rotation(a, 3, 'Z') @ d
            p = Vector((cx, cy, 0.625)) + dw * 0.03
            n = cyl(f'RCSn{i}', 0.006, 0.014, 8, r2=0.010)
            n.location = p
            n.rotation_euler = dw.to_track_quat('Z', 'Y').to_euler()
            link(n, M['engine'])

    # Docking adapter + top deck.
    link(lathe('DockCollar', [(0.20, 0.86), (0.13, 0.875), (0.12, 0.93), (0.0, 0.93)], 32, cap_bottom=False), M['hullDark'], bevel=0.003)
    link(lathe('DockRing', [(0.125, 0.93), (0.125, 0.945), (0.095, 0.945), (0.095, 0.935)], 32, cap_bottom=False, cap_top=False), M['hull'], bevel=0.002)
    for i in range(3):
        a = i / 3 * math.tau
        link(box(f'DockGuide{i}', (0.02, 0.012, 0.035), (0.11 * math.cos(a), 0.11 * math.sin(a), 0.955), (0, 0, a)), M['hull'], bevel=0.002)

    # Comms mast + high-gain dish, offset to the back.
    link(strut('Mast', (0.13, 0.12, 0.80), (0.15, 0.15, 1.00), 0.008), M['hullDark'])
    dish = lathe('Dish', [(0.0, 0.0), (0.03, 0.004), (0.06, 0.015), (0.065, 0.018)], 24, cap_top=False, cap_bottom=False)
    s = dish.modifiers.new('Solidify', 'SOLIDIFY')
    s.thickness = 0.003
    dish.location = (0.15, 0.15, 1.00)
    dish.rotation_euler = (math.radians(-35), math.radians(25), 0)
    link(dish, M['hull'])
    link(sphere('NavRed', 0.009, (-0.36, 0, 0.60), 8, 6), M['red'])
    link(sphere('NavGreen', 0.009, (0.36, 0, 0.60), 8, 6), M['green'])

    # Landing legs: 4 deployed legs between the bells, inverted tripod each.
    for i in range(4):
        a = i / 4 * math.tau + math.pi / 4
        c, s_ = math.cos(a), math.sin(a)
        foot = Vector((0.56 * c, 0.56 * s_, 0.022))
        hip = Vector((0.33 * c, 0.33 * s_, 0.42))
        knee = Vector((0.34 * c, 0.34 * s_, 0.28))
        side = Vector((-s_, c, 0)) * 0.10
        # Primary strut is a telescoping shock absorber: fat upper, thin lower.
        mid = hip.lerp(foot, 0.55)
        link(strut(f'LegUpper{i}', hip, mid, 0.020, 10), M['hull'], bevel=0.002)
        link(strut(f'LegLower{i}', mid, foot + Vector((0, 0, 0.02)), 0.012, 10), M['engine'])
        link(strut(f'LegCollar{i}', mid - (mid - hip).normalized() * 0.01, mid + (mid - hip).normalized() * 0.012, 0.024, 10), M['hullDark'])
        # Secondary (drag) struts to the aeroshell rim.
        for sgn in (-1, 1):
            link(strut(f'Drag{i}{sgn}', knee + side * sgn, foot + Vector((0, 0, 0.03)), 0.007, 6), M['hullDark'])
        # Hip fitting.
        link(box(f'Hip{i}', (0.05, 0.05, 0.05), hip, (0, 0, a)), M['hullDark'], bevel=0.006)
        # Footpad: shallow dish.
        fp = lathe(f'Footpad{i}', [(0.0, 0.0), (0.05, 0.004), (0.068, 0.016), (0.064, 0.024), (0.0, 0.026)], 16)
        fp.location = (foot.x, foot.y, 0)
        link(fp, M['hullDark'], bevel=0.002)

    # Crew ladder down the hatch-side leg area (+X).
    top, bot = Vector((0.44, 0, 0.345)), Vector((0.54, 0, 0.03))
    for y in (-0.035, 0.035):
        link(strut(f'LadderRail{y}', (top.x, y, top.z), (bot.x, y, bot.z), 0.004, 6), M['hullDark'])
    for k in range(6):
        t = (k + 0.5) / 6
        p = top.lerp(bot, t)
        link(strut(f'Rung{k}', (p.x, -0.035, p.z), (p.x, 0.035, p.z), 0.003, 6), M['hull'])


# ── The old procedural placeholder, for side-by-side comparison ────────────

def build_old(offset):
    root = []
    def add(o, m):
        o.location = Vector(o.location) + offset
        o.data.materials.append(m)
        for p in o.data.polygons:
            p.use_smooth = False
        root.append(o)
    add(cyl('OldBody', 0.4, 0.6, 12, loc=(0, 0, 0.55), r2=0.22), M['hull'])
    add(cyl('OldTop', 0.22, 0.3, 12, loc=(0, 0, 1.0), r2=0.0), M['hull'])
    add(cyl('OldShield', 0.45, 0.06, 16, loc=(0, 0, 0.24)), M['shield'])
    for i in range(4):
        a = i / 4 * math.tau
        leg = cyl(f'OldLeg{i}', 0.025, 0.4, 5, loc=(0.42 * math.cos(a), 0.42 * math.sin(a), 0.14))
        leg.rotation_euler = (math.sin(a) * 0.5, -math.cos(a) * 0.5, 0)
        add(leg, M['hullDark'])
    add(box('OldWin', (0.12, 0.02, 0.06), (0, -0.3, 0.7)), M['window'])
    return root


# ── Export ─────────────────────────────────────────────────────────────────

def export_glb():
    os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in PARTS:
        o.select_set(True)
    bpy.context.view_layer.objects.active = PARTS[0]
    # Apply modifiers and join into one mesh (one draw call per material in three.js).
    for o in PARTS:
        bpy.context.view_layer.objects.active = o
        for m in list(o.modifiers):
            bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.ops.object.select_all(action='DESELECT')
    for o in PARTS:
        o.select_set(True)
    bpy.context.view_layer.objects.active = PARTS[0]
    bpy.ops.object.join()
    lander = bpy.context.view_layer.objects.active
    lander.name = 'Lander'
    lander.data.name = 'Lander'
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.export_scene.gltf(
        filepath=GLB_OUT,
        export_format='GLB',
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_normals=True,
        export_materials='EXPORT',
        export_cameras=False,
        export_lights=False,
    )
    tris = sum(len(p.vertices) - 2 for p in lander.data.polygons)
    zs = [v.co.z for v in lander.data.vertices]
    print(f'[lander] exported {GLB_OUT}  tris={tris}  height={max(zs) - min(zs):.3f}  minZ={min(zs):.3f}')
    return lander


# ── Preview renders ────────────────────────────────────────────────────────

def setup_render():
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = SAMPLES
    sc.cycles.use_denoising = True
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        for kind in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI', 'METAL'):
            try:
                prefs.compute_device_type = kind
                prefs.get_devices()
                if any(d.type == kind for d in prefs.devices):
                    for d in prefs.devices:
                        d.use = d.type == kind
                    sc.cycles.device = 'GPU'
                    print(f'[lander] rendering on {kind}')
                    break
            except TypeError:
                continue
    except Exception as e:  # CPU fallback
        print('[lander] GPU setup failed, CPU render:', e)
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'
    sc.render.film_transparent = False
    world = bpy.data.worlds.new('Space')
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (*srgb(0x05070c), 1)
    bg.inputs['Strength'].default_value = 1.0
    sc.world = world
    # Hard key light (local star), cool fill, rim.
    def light(name, kind, energy, rot, color=(1, 1, 1), size=None):
        d = bpy.data.lights.new(name, kind)
        d.energy = energy
        d.color = color
        if size is not None:
            d.angle = size
        o = bpy.data.objects.new(name, d)
        o.rotation_euler = [math.radians(v) for v in rot]
        sc.collection.objects.link(o)
        return o
    light('Sun', 'SUN', 4.5, (50, 0, 35), srgb(0xfff1dc), math.radians(1.5))
    light('Fill', 'SUN', 0.35, (70, 0, -140), srgb(0x6f8fc0), math.radians(20))
    light('Rim', 'SUN', 1.6, (-60, 0, 170), srgb(0xbfd8ff), math.radians(3))
    # Regolith ground so the legs read as standing on something.
    g = mesh_obj('Ground', _ground_bm())
    gm = mat('Regolith', srgb(0x6e4a36), rough=0.95)
    g.data.materials.append(gm)


def _ground_bm():
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=20)
    return bm


def camera(loc, target, lens=50):
    sc = bpy.context.scene
    cam = sc.camera
    if cam is None:
        cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam'))
        sc.collection.objects.link(cam)
        sc.camera = cam
    cam.data.lens = lens
    cam.location = loc
    cam.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()


def render(name, res=(1600, 1200)):
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    os.makedirs(PREVIEW_DIR, exist_ok=True)
    sc.render.filepath = os.path.join(PREVIEW_DIR, f'lander_{name}.png')
    bpy.ops.render.render(write_still=True)
    print(f'[lander] wrote {sc.render.filepath}')


def main():
    reset()
    make_materials()
    build_lander()
    export_glb()
    if not DO_RENDER:
        return
    setup_render()
    # Hero: low three-quarter from the front-left, star behind the right shoulder.
    camera((-1.9, -2.6, 0.75), (0, 0, 0.48), lens=55)
    render('hero')
    # Rear three-quarter from above: dish, docking ring, radiators.
    camera((2.3, 2.0, 1.9), (0, 0, 0.45), lens=55)
    render('rear')
    # Side-by-side with the current placeholder.
    old = build_old(Vector((-1.25, 0, 0)))
    camera((-0.62, -3.9, 1.05), (-0.62, 0, 0.5), lens=50)
    render('compare', res=(1800, 1000))


if __name__ == '__main__':
    main()
