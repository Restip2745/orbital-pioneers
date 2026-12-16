"""
Shared helpers for the Orbital Dawn model scripts (Blender 5.3, run headless).

Each model script does `sys.path.insert(0, HERE); from common import *`, builds
its parts with the mesh helpers (every `link()`ed part is collected in PARTS),
then calls join() / export_glb() and the preview-render helpers.
"""

import math
import os
import sys

import bpy
import bmesh
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
MODEL_DIR = os.path.join(ROOT, 'src', 'models')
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



# ── Join + export ──────────────────────────────────────────────────────────

def join(parts, name):
    """Apply modifiers and join parts into one mesh object (one draw call per material)."""
    for o in parts:
        bpy.context.view_layer.objects.active = o
        for m in list(o.modifiers):
            bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    obj.data.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    zs = [v.co.z for v in obj.data.vertices]
    print(f'[model] {name}: tris={tris} height={max(zs) - min(zs):.3f} minZ={min(zs):.3f}')
    return obj


def export_glb(objs, filename):
    """Export the given objects (Y-up) as src/models/<filename>."""
    path = os.path.join(MODEL_DIR, filename)
    os.makedirs(MODEL_DIR, exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_normals=True,
        export_materials='EXPORT',
        export_cameras=False,
        export_lights=False,
    )
    print(f'[model] exported {path}')
    return path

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
                    print(f'[model] rendering on {kind}')
                    break
            except TypeError:
                continue
    except Exception as e:  # CPU fallback
        print('[model] GPU setup failed, CPU render:', e)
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
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=400)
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
    """Write docs/models/<name>.png."""
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    os.makedirs(PREVIEW_DIR, exist_ok=True)
    sc.render.filepath = os.path.join(PREVIEW_DIR, f'{name}.png')
    bpy.ops.render.render(write_still=True)
    print(f'[model] wrote {sc.render.filepath}')


