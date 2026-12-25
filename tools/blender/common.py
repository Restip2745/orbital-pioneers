"""
Shared helpers for the Orbital Dawn model scripts (Blender 5.3, run headless).

Each model script does `sys.path.insert(0, HERE); from common import *`, builds
its parts with the mesh helpers (every `link()`ed part is collected in PARTS),
then calls join() / export_glb() and the preview-render helpers.
"""

import gzip
import json
import math
import os
import random
import struct
import sys
import zlib
from contextlib import contextmanager

import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

import rig as RIG  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
MODEL_DIR = os.path.join(ROOT, 'src', 'models')
PREVIEW_DIR = os.environ.get('MODEL_PREVIEWS') or os.path.join(ROOT, 'docs', 'models')

# Which shared texture set each material uses (the game reads the same file).
with open(os.path.join(MODEL_DIR, 'surfaces.json'), encoding='utf8') as _f:
    SURFACES = json.load(_f)
KIND_OF = {name: kind for kind, names in SURFACES['materials'].items() for name in names}

# Per script: the size of one texture tile in model units, the reach of the baked
# contact shadow, and whether the model stands on ground (z = 0 occludes, dust gathers low).
CFG = {'tile': 0.25, 'ao': 0.16, 'ground': False, 'dust': 0.0, 'split': 0.0, 'wire': 0.0}


def configure(**kw):
    CFG.update(kw)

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
    m['base'], m['metal'], m['rough'] = color, metal, rough
    return m


def srgb(h):
    """Hex sRGB -> linear tuple (Blender colour inputs are linear)."""
    def ch(v):
        v /= 255.0
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return (ch((h >> 16) & 255), ch((h >> 8) & 255), ch(h & 255))



# ── Mesh helpers ───────────────────────────────────────────────────────────

PARTS = []
_BONE = ['']


def use_bone(name=''):
    """Everything linked from here on moves with this bone (see rig.py); '' for none."""
    _BONE[0] = name


def link(obj, material, bevel=0.0, segments=1, smooth_angle=35):
    if obj.get('wire'):
        smooth_angle = 180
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
        elif len(e.link_faces) != 2 and smooth_angle < 180:
            e.smooth = False
    bm.to_mesh(obj.data)
    bm.free()
    if _BONE[0]:
        obj['bone'] = _BONE[0]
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
    return round_uv(mesh_obj(name, bm))


def round_uv(obj):
    """Mark a part turned around its own Z, so its texture wraps around it."""
    obj['round'] = 1
    return obj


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
    obj = round_uv(mesh_obj(name, bm))
    obj.location = loc
    obj.rotation_euler = rot
    return obj


def sphere(name, r, loc, seg=16, rings=10):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=r)
    obj = round_uv(mesh_obj(name, bm))
    obj.location = loc
    return obj


def strut(name, a, b, r, sides=8):
    """Cylinder from point a to point b."""
    a, b = Vector(a), Vector(b)
    d = b - a
    if r <= CFG['wire']:
        # Rails, rungs, stays: an open tube shaded round is plenty at this size.
        bm = bmesh.new()
        n = min(sides, 4)
        rings = [[bm.verts.new((r * math.cos(k / n * math.tau), r * math.sin(k / n * math.tau), z)) for k in range(n)] for z in (-d.length / 2, d.length / 2)]
        for k in range(n):
            bm.faces.new((rings[0][k], rings[0][(k + 1) % n], rings[1][(k + 1) % n], rings[1][k]))
        obj = mesh_obj(name, bm)
        obj['wire'] = 1
    else:
        obj = cyl(name, r, d.length, sides)
    obj.location = (a + b) / 2
    obj.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    return obj



# ── Placing groups of parts ───────────────────────────────────────────────

@contextmanager
def placed(loc=(0, 0, 0), rz=0.0, matrix=None, scale=1.0):
    """Everything linked inside is built at the origin, then moved there as a group."""
    start = len(PARTS)
    yield
    m = matrix or (Matrix.Translation(loc) @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Scale(scale, 4))
    for o in PARTS[start:]:
        o.matrix_basis = m @ o.matrix_basis


def facing(loc, out, up=(0, 0, 1)):
    """Frame at `loc` whose local -Y points along `out` and local Z along `up`: for things mounted on a wall."""
    y = -Vector(out).normalized()
    z = Vector(up)
    z = (z - y * z.dot(y)).normalized()
    x = y.cross(z)
    return Matrix.Translation(loc) @ Matrix((x, y, z)).transposed().to_4x4()


def sweep(name, points, r, material, sides=8, bend=None):
    """A pipe through the points, with rounded elbows (radius `bend`, default 2.5 r)."""
    pts = [Vector(p) for p in points]
    bend = 2.5 * r if bend is None else bend
    path = [pts[0]]
    for a, b, c in zip(pts, pts[1:], pts[2:]):
        u, v = (a - b), (c - b)
        k = min(bend, u.length * 0.45, v.length * 0.45)
        p0, p1 = b + u.normalized() * k, b + v.normalized() * k
        for t in (0.0, 0.5, 1.0):
            path.append((1 - t) ** 2 * p0 + 2 * t * (1 - t) * b + t * t * p1)
    path.append(pts[-1])
    bm = bmesh.new()
    n = None
    prev = None
    for i, p in enumerate(path):
        d = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        if n is None:
            n = d.orthogonal().normalized()
        n = (n - d * n.dot(d)).normalized()
        w = d.cross(n)
        ring = [bm.verts.new(p + (n * math.cos(k / sides * math.tau) + w * math.sin(k / sides * math.tau)) * r) for k in range(sides)]
        if prev:
            for k in range(sides):
                bm.faces.new((prev[k], prev[(k + 1) % sides], ring[(k + 1) % sides], ring[k]))
        else:
            bm.faces.new(list(reversed(ring)))
        prev = ring
    bm.faces.new(prev)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return link(mesh_obj(name, bm), material, smooth_angle=50)


# ── Join + export ──────────────────────────────────────────────────────────

def _uv(me, scale, tile, rnd, wraps):
    """Texture coordinates in tiles: wrapped around turned parts, box-projected on everything else."""
    n = len(me.loops)
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3) * np.abs(scale)
    vi = np.empty(n, np.int64)
    me.loops.foreach_get('vertex_index', vi)
    p = co[vi]
    npoly = len(me.polygons)
    fn = np.empty(npoly * 3)
    me.polygons.foreach_get('normal', fn)
    fn = fn.reshape(-1, 3)
    tot = np.empty(npoly, np.int64)
    me.polygons.foreach_get('loop_total', tot)
    face = np.repeat(np.arange(npoly), tot)
    ax = np.argmax(np.abs(fn), 1)[face]
    q = p / tile
    uv = np.where((ax == 0)[:, None], q[:, [1, 2]], np.where((ax == 1)[:, None], q[:, [0, 2]], q[:, [0, 1]]))
    if wraps and n:
        side = np.abs(fn[face, 2]) < 0.75
        R = np.hypot(co[:, 0], co[:, 1]).max()
        turns = max(1, round(math.tau * R / tile))
        u = np.arctan2(p[:, 1], p[:, 0]) / math.tau * turns
        hi = np.full(npoly, -1e9)
        np.maximum.at(hi, face, u)
        u = np.where(hi[face] - u > turns / 2, u + turns, u)
        uv = np.where(side[:, None], np.stack([u, q[:, 2]], 1), uv)
    # Each part starts somewhere else on the sheet, so neighbours don't match.
    return uv + [rnd.random(), rnd.random()]


def _shade(bm, col, tint):
    """Contact shadow (ray-cast, with the ground when the model stands on it) and dust near the ground, per corner."""
    reach, ground = CFG['ao'], CFG['ground']
    tree = BVHTree.FromBMesh(bm, epsilon=0.0)
    rays = []
    for i in range(28):
        z = math.sqrt(1 - (i + 0.5) / 28)
        a = i * 2.399963
        rays.append((math.sqrt(1 - z * z) * math.cos(a), math.sqrt(1 - z * z) * math.sin(a), z))
    seen = {}
    buried = []

    def closed(p, n):
        """No way out within a hair of the surface: nobody will ever see this spot."""
        t = n.orthogonal().normalized()
        b = n.cross(t)
        for x, y, z in rays[::2]:
            d = t * x + b * y + n * z
            if ground and d.z < 0 and -p.z / d.z < reach * 0.2:
                continue
            if tree.ray_cast(p, d, reach * 0.2)[3] is None:
                return False
        return True
    for f in bm.faces:
        c = f.calc_center_median()
        if not CFG.get('keep') and closed(c + f.normal * reach * 0.006, f.normal) and all(closed(v.co.lerp(c, q) + f.normal * reach * 0.006, f.normal) for q in (0.08, 0.35, 0.65) for v in f.verts):
            buried.append(f)
            continue
        for lp in f.loops:
            n = lp.vert.normal if f.smooth and all(e.smooth for e in lp.vert.link_edges) else f.normal
            key = (lp.vert.index, round(n.x * 4), round(n.y * 4), round(n.z * 4))
            k = seen.get(key)
            if k is None:
                # Start a little inside the face, so corners of touching parts don't go black.
                p = lp.vert.co.lerp(f.calc_center_median(), 0.06) + n * reach * 0.012
                t = n.orthogonal().normalized()
                b = n.cross(t)
                occ = 0.0
                for x, y, z in rays:
                    d = t * x + b * y + n * z
                    hit = tree.ray_cast(p, d, reach)[3]
                    if ground and d.z < 0 and p.z > 0:
                        g = -p.z / d.z
                        if g < reach and (hit is None or g < hit):
                            hit = g
                    if hit is not None:
                        occ += 1 - (hit / reach) ** 1.5
                k = 1 - 0.78 * occ / len(rays)
                if CFG['dust'] and f.material_index >= 0:
                    low = max(0.0, 1 - max(p.z, 0) / CFG['dust']) * (0.6 + 0.4 * math.sin(p.x * 91 + p.y * 57))
                    k = (k * (1 - 0.16 * low), k * (1 - 0.24 * low), k * (1 - 0.33 * low))
                else:
                    k = (k, k, k)
                seen[key] = k
            s = lp[tint].uv.x
            lp[col] = (min(1, k[0] * s), min(1, k[1] * s), min(1, k[2] * s), 1.0)
    bmesh.ops.delete(bm, geom=buried, context='FACES')


def join(parts, name, bones=None):
    """Apply modifiers and join parts into one mesh object (one draw call per material)."""
    rnd = random.Random(zlib.crc32(name.encode()))
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    mats = []
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new('UVMap')
    tint = bm.loops.layers.uv.new('Tint')
    # Each vertex follows one bone, or two: 'weight' of 255 belongs to the first, the rest to the second.
    owner, second, share = (bm.verts.layers.int.new(n) for n in ('bone', 'bone2', 'weight')) if bones else (None,) * 3
    for o in parts:
        first = len(bm.verts)
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg)
        m = o.data.materials[0]
        if m.name not in mats:
            mats.append(m.name)
        me.polygons.foreach_set('material_index', [mats.index(m.name)] * len(me.polygons))
        for l in list(me.uv_layers):
            me.uv_layers.remove(l)
        world = o.matrix_basis
        uv = _uv(me, np.array(world.to_scale()), o.get('tile') or CFG['tile'], rnd, bool(o.get('round')))
        if o.get('wire'):
            uv[:] = uv[0]
        me.uv_layers.new(name='UVMap').data.foreach_set('uv', uv.astype(np.float32).ravel())
        # Parts age differently: a slightly different tone each. Lamps and glass stay as they are.
        glow = m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value > 0
        t = 1.0 if glow else 0.9 + 0.1 * rnd.random()
        me.uv_layers.new(name='Tint').data.foreach_set('uv', np.full(len(me.loops) * 2, t, np.float32))
        me.transform(world)
        if world.determinant() < 0:
            me.flip_normals()
        bm.from_mesh(me)
        if bones:
            bm.verts.ensure_lookup_table()
            blend = [tuple(q.vector) for q in o.data.attributes['blend'].data] if 'blend' in o.data.attributes else None
            for k, v in enumerate(bm.verts[first:]):
                if blend:
                    v[owner], v[second], v[share] = (round(q) for q in blend[k])
                else:
                    v[owner], v[share] = bones.index(o['bone']), 255
        bpy.data.meshes.remove(me)
        old = o.data
        bpy.data.objects.remove(o)
        if old.users == 0:
            bpy.data.meshes.remove(old)
    if CFG['split']:
        # Big flat faces get a few more corners, so the baked shading has something to vary over.
        for _ in range(3):
            long = {e for f in bm.faces if f.calc_area() > CFG['split'] ** 2 for e in f.edges if e.calc_length() > CFG['split'] * 1.5}
            if not long:
                break
            bmesh.ops.subdivide_edges(bm, edges=list(long), cuts=1, use_grid_fill=True)
    bm.normal_update()
    bm.verts.index_update()
    col = bm.loops.layers.float_color.new('Col')
    _shade(bm, col, tint)
    bm.loops.layers.uv.remove(bm.loops.layers.uv['Tint'])
    obj = mesh_obj(name, bm)
    obj.data.name = name
    for m in mats:
        obj.data.materials.append(bpy.data.materials[m])
    # Normals follow the big faces, so bevels read as soft edges instead of rounding the panel.
    bpy.context.view_layer.objects.active = obj
    w = obj.modifiers.new('Weighted', 'WEIGHTED_NORMAL')
    w.keep_sharp = True
    w.weight = 80
    bpy.ops.object.modifier_apply(modifier=w.name)
    tris = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    zs = [v.co.z for v in obj.data.vertices]
    print(f'[model] {name}: tris={tris} height={max(zs) - min(zs):.3f} minZ={min(zs):.3f}')
    return obj


def _batches(names):
    """
    Which materials can be drawn together: same texture set, both bare metal or both painted.
    Their own colours go into the vertices, so a model costs a handful of draw calls however
    many colours it uses. Lamps, glass and anything see-through stay on their own.
    """
    groups = {}
    for n in names:
        m = bpy.data.materials[n]
        glow = m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value > 0
        kind = KIND_OF.get(n)
        alone = glow or not kind or m.get('alpha', 1.0) < 1 or m.get('double')
        key = n if alone else f"{kind}_{'bare' if m['metal'] > 0.45 else 'paint'}"
        groups.setdefault(key, []).append(m)
    return groups


def _material_json(key, ms):
    p = ms[0].node_tree.nodes['Principled BSDF'].inputs
    r4 = lambda v: round(float(v), 4)
    a = r4(ms[0].get('alpha', 1.0))
    peak = max(max(m['base']) for m in ms)
    base = [peak] * 3 if len(ms) > 1 else list(ms[0]['base'])
    out = {'name': key, 'pbrMetallicRoughness': {
        'baseColorFactor': [r4(c) for c in base] + [a],
        'metallicFactor': r4(sum(m['metal'] for m in ms) / len(ms)),
        'roughnessFactor': r4(sum(m['rough'] for m in ms) / len(ms))}}
    if a < 1:
        out['alphaMode'] = 'BLEND'
    if ms[0].get('double'):
        out['doubleSided'] = True
    k = p['Emission Strength'].default_value
    if k > 0:
        out['emissiveFactor'] = [r4(c) for c in list(p['Emission Color'].default_value)[:3]]
        out['extensions'] = {'KHR_materials_emissive_strength': {'emissiveStrength': r4(k)}}
    return out


def export_glb(objs, filename, rigs=None):
    """
    Write the objects (Y-up) as src/models/<filename>.gz: positions in 16 bits, normals and
    baked shading in 8, texture coordinates in 16 (KHR_mesh_quantization), then gzip.
    src/render/assets.ts turns the positions back into plain floats when it loads them.
    `rigs` maps a model to its (joint positions, motions): it gets a skeleton and clips (rig.py).
    """
    blob, views, accs, meshes, nodes, mats = bytearray(), [], [], [], [], []
    U = SURFACES['uvScale']

    def add(arr, ctype, kind, norm=False, target=34962, **extra):
        while len(blob) % 4:
            blob.append(0)
        views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': arr.nbytes, 'target': target})
        if target == 34962:
            views[-1]['byteStride'] = arr.nbytes // len(arr)
        if target is None:
            views[-1].pop('target')
        blob.extend(arr.tobytes())
        a = {'bufferView': len(views) - 1, 'componentType': ctype, 'count': len(arr), 'type': kind, **extra}
        if norm:
            a['normalized'] = True
        accs.append(a)
        return len(accs) - 1

    total = 0
    roots, skins, anims = [], [], []
    groups = _batches(dict.fromkeys(m.name for o in objs for m in o.data.materials))
    group_of = {m.name: key for key, ms in groups.items() for m in ms}
    tone = {m.name: (np.array(m['base']) / max(max(q['base']) for q in ms) if len(ms) > 1 else np.ones(3)) for ms in groups.values() for m in ms}
    mats = list(groups)
    for o in objs:
        me = o.data
        me.calc_loop_triangles()
        nl, nt = len(me.loops), len(me.loop_triangles)
        co = np.empty(len(me.vertices) * 3, np.float64); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
        vi = np.empty(nl, np.int64); me.loops.foreach_get('vertex_index', vi)
        no = np.empty(nl * 3, np.float64); me.corner_normals.foreach_get('vector', no); no = no.reshape(-1, 3)
        uv = np.empty(nl * 2, np.float64); me.uv_layers['UVMap'].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
        cl = np.empty(nl * 4, np.float64); me.color_attributes['Col'].data.foreach_get('color', cl); cl = cl.reshape(-1, 4)
        tl = np.empty(nt * 3, np.int64); me.loop_triangles.foreach_get('loops', tl)
        tm = np.empty(nt, np.int64); me.loop_triangles.foreach_get('material_index', tm)
        lo, hi = co.min(0), co.max(0)
        mid, half = (lo + hi) / 2, float((hi - lo).max() / 2)
        # Rounded to what the eye can use (13 bits of position, 1/128 tile, 5-6 bits of normal and tone): it squeezes far better.
        step = lambda v, full, k: np.clip(np.round(v * full / k) * k, -full, full).astype(np.int16)
        P = step((co[vi] - mid) / half, 32767, 8)
        Q = step(no, 127, 4)
        T = step(uv / U, 32767, 8)
        C = step(np.clip(cl[:, :3], 0, 1), 255, 5)
        yup = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)
        rig = (rigs or {}).get(o.name)
        B = np.zeros((3, len(me.vertices)), np.int32)
        if rig:
            for k, n in enumerate(('bone', 'bone2', 'weight')):
                me.attributes[n].data.foreach_get('value', B[k])
        rows = np.concatenate([yup(P), yup(Q), T, C, B.T[vi]], 1).astype(np.int16)
        prims = []
        parts = {}
        for k, m in enumerate(me.materials):
            loops = tl[np.repeat(tm == k, 3)]
            if len(loops):
                sub = rows[loops].copy()
                sub[:, 8:11] = np.round(sub[:, 8:11] * tone[m.name])
                parts.setdefault(group_of[m.name], []).append(sub)
        for key, subs in parts.items():
            kind = KIND_OF.get(groups[key][0].name)
            sub = np.concatenate(subs)
            if not kind:
                sub[:, 6:8] = 0
            _, first, inv = np.unique(sub, axis=0, return_index=True, return_inverse=True)
            # Vertices in the order the triangles use them: compresses and draws better.
            order = np.argsort(first)
            rank = np.empty_like(order); rank[order] = np.arange(len(order))
            v = sub[first[order]]
            idx = rank[inv.ravel()]
            assert len(v) < 65535, f'{o.name}/{key}: too many vertices'
            pad = np.zeros((len(v), 1), np.int16)
            pos = np.concatenate([v[:, :3], pad], 1)
            att = {
                'POSITION': add(pos, 5122, 'VEC3', True, min=[int(x) for x in pos[:, :3].min(0)], max=[int(x) for x in pos[:, :3].max(0)]),
                'NORMAL': add(np.concatenate([v[:, 3:6], pad], 1).astype(np.int8), 5120, 'VEC3', True),
                'COLOR_0': add(np.concatenate([v[:, 8:11], pad + 255], 1).astype(np.uint8), 5121, 'VEC4', True),
            }
            if kind:
                att['TEXCOORD_0'] = add(v[:, 6:8].copy(), 5122, 'VEC2', True)
            if rig:
                att['JOINTS_0'] = add(np.concatenate([v[:, 11:13], pad, pad], 1).astype(np.uint8), 5121, 'VEC4')
                att['WEIGHTS_0'] = add(np.concatenate([v[:, 13:14], 255 - v[:, 13:14], pad, pad], 1).astype(np.uint8), 5121, 'VEC4', True)
            prims.append({'attributes': att, 'indices': add(idx.astype(np.uint16), 5123, 'SCALAR', target=34963), 'material': mats.index(key)})
            total += len(v)
        meshes.append({'name': o.name, 'primitives': prims})
        if rig:
            # A skinned mesh ignores its node's transform: the joints' inverse bind matrices undo the quantizing instead.
            rest, motions = rig
            y3 = lambda q: (float(q[0]), float(q[2]), float(-q[1]))
            top = len(nodes)
            roots.append(top)
            nodes.append({'name': o.name, 'children': [top + 1, top + 2]})
            nodes.append({'name': f'{o.name}_Body', 'mesh': len(meshes) - 1, 'skin': len(skins)})
            at = {b: top + 2 + k for k, b in enumerate(RIG.BONES)}
            ibm = []
            for b in RIG.BONES:
                up = RIG.PARENT[b]
                kids = [at[c] for c in RIG.BONES if RIG.PARENT[c] == b]
                nodes.append({'name': f'{o.name}_{b}', 'translation': list(y3(rest[b] - (rest[up] if up else Vector((0, 0, 0)))))} | ({'children': kids} if kids else {}))
                off = y3(Vector([float(c) for c in mid]) - rest[b])
                ibm.append([half, 0, 0, 0, 0, half, 0, 0, 0, 0, half, 0, *off, 1])
            skins.append({'joints': [at[b] for b in RIG.BONES], 'skeleton': at[RIG.BONES[0]], 'inverseBindMatrices': add(np.array(ibm, np.float32), 5126, 'MAT4', target=None)})
            for act, motion in motions.items():
                times, tracks = RIG.sample(rest, motion)
                tin = add(np.array(times, np.float32), 5126, 'SCALAR', target=None, min=[0.0], max=[float(times[-1])])
                an = {'name': f'{o.name}_{act}', 'channels': [], 'samplers': []}

                def track(node, path, out_):
                    an['channels'].append({'sampler': len(an['samplers']), 'target': {'node': node, 'path': path}})
                    an['samplers'].append({'input': tin, 'output': out_, 'interpolation': 'LINEAR'})
                for b, keys in tracks.items():
                    q = np.array([[*y3((k[1].x, k[1].y, k[1].z)), k[1].w] for k in keys])
                    track(at[b], 'rotation', add(np.round(q * 32767).astype(np.int16), 5122, 'VEC4', True, target=None))
                    if RIG.PARENT[b] is None:
                        track(at[b], 'translation', add(np.array([y3(k[0]) for k in keys], np.float32), 5126, 'VEC3', target=None))
                anims.append(an)
            continue
        roots.append(len(nodes))
        nodes.append({'name': o.name, 'mesh': len(meshes) - 1, 'translation': [float(mid[0]), float(mid[2]), float(-mid[1])], 'scale': [half] * 3})
    while len(blob) % 4:
        blob.append(0)
    doc = {
        'asset': {'version': '2.0', 'generator': 'orbital-dawn tools/blender'},
        'extensionsUsed': ['KHR_mesh_quantization', 'KHR_materials_emissive_strength'], 'extensionsRequired': ['KHR_mesh_quantization'],
        'scene': 0, 'scenes': [{'nodes': roots}], 'nodes': nodes, 'meshes': meshes,
        'materials': [_material_json(k, ms) for k, ms in groups.items()],
        'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}],
    }
    if skins:
        doc['skins'], doc['animations'] = skins, anims
    js = json.dumps(doc, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    glb = struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(blob)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(blob), b'BIN\0') + bytes(blob)
    path = os.path.join(MODEL_DIR, filename + '.gz')
    with open(path, 'wb') as f:
        f.write(gzip.compress(glb, 9, mtime=0))
    print(f'[model] exported {path}: {total} vertices, {len(glb) // 1024} KB, {os.path.getsize(path) // 1024} KB gzipped')
    return path


def dress_materials():
    """Put the shared textures and the baked shading on the materials, for the preview renders."""
    tex = os.path.join(MODEL_DIR, 'textures')
    for m in bpy.data.materials:
        if 'base' not in m:
            continue
        nt = m.node_tree
        bsdf = nt.nodes['Principled BSDF']
        node = nt.nodes.new
        ln = nt.links.new
        rgb = lambda c: (*c, 1.0)
        vc = node('ShaderNodeVertexColor')
        vc.layer_name = 'Col'

        def mul(a, b):
            x = node('ShaderNodeMix')
            x.data_type = 'RGBA'
            x.blend_type = 'MULTIPLY'
            x.inputs[0].default_value = 1.0
            ln(a, x.inputs[6])
            if isinstance(b, tuple):
                x.inputs[7].default_value = b
            else:
                ln(b, x.inputs[7])
            return x.outputs[2]
        out = mul(vc.outputs['Color'], rgb(m['base']))
        bsdf.inputs['Alpha'].default_value = m.get('alpha', 1.0)
        kind = KIND_OF.get(m.name)
        if kind:
            uv = node('ShaderNodeUVMap')
            uv.uv_map = 'UVMap'

            def img(k, space):
                f = os.path.join(tex, f'{kind}_{k}.webp')
                if not os.path.exists(f):
                    return None
                n = node('ShaderNodeTexImage')
                n.image = bpy.data.images.load(f, check_existing=True)
                n.image.colorspace_settings.name = space
                ln(uv.outputs[0], n.inputs[0])
                return n.outputs[0]
            out = mul(out, img('c', 'sRGB'))
            nm = node('ShaderNodeNormalMap')
            nm.uv_map = 'UVMap'
            nm.inputs['Strength'].default_value = SURFACES['kinds'][kind]['normal']
            ln(img('n', 'Non-Color'), nm.inputs['Color'])
            ln(nm.outputs[0], bsdf.inputs['Normal'])
            r = img('r', 'Non-Color')
            if r:
                x = node('ShaderNodeMath')
                x.operation = 'MULTIPLY'
                ln(r, x.inputs[0])
                x.inputs[1].default_value = m['rough']
                ln(x.outputs[0], bsdf.inputs['Roughness'])
        ln(out, bsdf.inputs['Base Color'])

# ── Preview renders ────────────────────────────────────────────────────────

def setup_render():
    dress_materials()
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
    gm = mat('PreviewGround', srgb(0x6e4a36), rough=0.95)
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


