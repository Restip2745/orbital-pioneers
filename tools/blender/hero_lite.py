"""
Orbital Dawn: light versions of the opening's robot and pressure suit, for the game itself.

The opening's figures (public/hero/*.glb.gz, made by tools/blender/hero) are the originals: 130 to
150 thousand triangles on a 56-bone skeleton, standing with their arms out. Here each of their
parts is thinned out, the figure is stood the way the game's motions expect (arms down, legs
straight) and its weights are handed to the 15 bones of rig.py. The shading of the fine model is
kept: every corner takes the direction of the fine surface it stands for.
"""

import gzip
import json
import math
import os
import struct

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

import rig
from common import link, mesh_obj

HERO = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'hero')

# Fine bone → what it becomes: (game bone, share) pairs.
TO_GAME = {'Hips': [('Hips', 1)], 'Spine1': [('Hips', .67), ('Chest', .33)], 'Spine2': [('Hips', .33), ('Chest', .67)], 'Chest': [('Chest', 1)],
           'Neck': [('Chest', .5), ('Head', .5)], 'Head': [('Head', 1)]}
for _s in 'LR':
    TO_GAME.update({f'Eye_{_s}': [('Head', 1)], f'Clavicle_{_s}': [('Chest', 1)], f'Twist_{_s}': [(f'Forearm_{_s}', 1)], f'Toe_{_s}': [(f'Foot_{_s}', 1)]})
    TO_GAME.update({f'{b}_{_s}': [(f'{b}_{_s}', 1)] for b in ('UpperArm', 'Forearm', 'Hand', 'Thigh', 'Shin', 'Foot')})
    TO_GAME.update({f'F{f}{j}_{_s}': [(f'Hand_{_s}', 1)] for f in range(1, 6) for j in (1, 2, 3)})


def read(name):
    """(bone names, parents, resting places, {material: (points, normals, triangles, weights)}), Z up."""
    raw = gzip.open(os.path.join(HERO, name)).read()
    n = struct.unpack('<I', raw[12:16])[0]
    doc = json.loads(raw[20:20 + n])
    blob = raw[28 + n:]

    def acc(i):
        a = doc['accessors'][i]
        v = doc['bufferViews'][a['bufferView']]
        t = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}[a['componentType']]
        k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
        size = np.dtype(t).itemsize
        step = v.get('byteStride') or size * k
        at = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        rows = np.lib.stride_tricks.as_strided(np.frombuffer(blob, np.uint8, offset=at), (a['count'], size * k), (step, 1))
        out = np.frombuffer(rows.tobytes(), t).reshape(-1, k)
        return out / np.iinfo(t).max if a.get('normalized') else out
    zup = lambda a: np.stack([a[:, 0], -a[:, 2], a[:, 1]], 1).astype(float)
    nodes = doc['nodes']
    joints = doc['skins'][0]['joints']
    names = [nodes[j]['name'] for j in joints]
    parent = {nodes[c]['name']: nodes[j]['name'] for j in joints for c in nodes[j].get('children', [])}
    rest = {}
    for j in joints:  # parents come first
        b = nodes[j]['name']
        x, y, z = nodes[j].get('translation', (0, 0, 0))
        rest[b] = Vector((x, -z, y)) + (rest[parent[b]] if b in parent else Vector())
    out = {}
    for m in nodes:
        if 'mesh' not in m:
            continue
        p = doc['meshes'][m['mesh']]['primitives'][0]
        a = p['attributes']
        P, N = zup(acc(a['POSITION'])), zup(acc(a['NORMAL']))
        W = np.zeros((len(P), len(names)))
        J, w = acc(a['JOINTS_0']).astype(int), acc(a['WEIGHTS_0'])
        for k in range(4):
            np.add.at(W, (np.arange(len(P)), J[:, k]), w[:, k])
        key = m['name'].split('_', 1)[1]
        T = acc(p['indices']).reshape(-1, 3).astype(int)
        if key in out:
            q = out[key]
            T = np.concatenate([q[2], T + len(q[0])])
            P, N, W = (np.concatenate([u, v]) for u, v in ((q[0], P), (q[1], N), (q[3], W)))
        out[key] = (P, N, T, W)
    return names, parent, rest, out


def frame(z, x):
    z = Vector(z).normalized()
    x = Vector(x)
    x = (x - z * x.dot(z)).normalized()
    return Matrix((x, z.cross(x), z)).transposed()


def stand(names, parent, rest):
    """Where each fine bone goes when the figure stands at ease: {bone: matrix}, and the new joints."""
    turn = {b: Matrix.Identity(3) for b in names}
    down = Vector((0, 0, -1))
    X = Vector((1, 0, 0))
    for s, k in (('L', 1), ('R', -1)):
        U, F, W, H = (rest[f'{b}_{s}'] for b in ('UpperArm', 'Forearm', 'Hand', 'F31'))
        # The same easy arm the motions were made for: elbow a little out, forearm a little ahead.
        du, df = Vector((k * .19, .05, -.98)).normalized(), Vector((k * -.02, -.50, -.86)).normalized()
        turn[f'UpperArm_{s}'] = frame(du, du.cross(df)) @ frame(F - U, (F - U).cross(W - F)).transposed()
        fore = turn[f'Forearm_{s}'] = frame(df, du.cross(df)) @ frame(W - F, (F - U).cross(W - F)).transposed()
        # Palms face the body, fingers a little curled.
        back = Vector((0, .86, -.50))
        hand = turn[f'Hand_{s}'] = frame(df, back) @ frame(H - W, rest[f'F51_{s}'] - rest[f'F21_{s}']).transposed()
        roll = (hand @ fore.transposed()).to_quaternion()
        roll = Quaternion((roll.w, *(df * Vector((roll.x, roll.y, roll.z)).dot(df)))).normalized()
        turn[f'Twist_{s}'] = Quaternion().slerp(roll, .6).to_matrix() @ fore
        for f in range(1, 6):
            q = hand
            for j, a in enumerate((8, 12, 8) if f == 1 else (14, 20, 14)):
                q = turn[f'F{f}{j + 1}_{s}'] = Matrix.Rotation(math.radians(a * k), 3, back) @ q
        T, K, A = (rest[f'{b}_{s}'] for b in ('Thigh', 'Shin', 'Foot'))
        turn[f'Thigh_{s}'] = frame(down, X) @ frame(K - T, X).transposed()
        turn[f'Shin_{s}'] = frame(down, X) @ frame(A - K, X).transposed()
    at, mats = {}, {}
    for b in names:
        p = parent.get(b)
        at[b] = at[p] + turn[p] @ (rest[b] - rest[p]) if p else rest[b].copy()
        mats[b] = Matrix.Translation(at[b]) @ turn[b].to_4x4() @ Matrix.Translation(-rest[b])
    return mats, at


def islands(P, T):
    """Loose pieces of a triangle soup, corners at the same place taken as one: (points, their first use, [triangles])."""
    _, first, inv = np.unique(np.round(P, 5), axis=0, return_index=True, return_inverse=True)
    T = inv.ravel()[T]
    T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]
    lab = np.arange(len(first))
    while True:
        low = lab[T].min(1)
        new = lab.copy()
        for k in range(3):
            np.minimum.at(new, T[:, k], low)
        new = new[new]
        if (new == lab).all():
            break
        lab = new
    of = lab[T[:, 0]]
    return first, [T[of == i] for i in np.unique(of)]


def thin(P, T, ratio):
    """A piece with about `ratio` of its triangles: (points, triangles)."""
    used, inv = np.unique(T, return_inverse=True)
    me = bpy.data.meshes.new('piece')
    me.from_pydata(P[used].tolist(), [], inv.reshape(-1, 3).tolist())
    o = bpy.data.objects.new('piece', me)
    bpy.context.collection.objects.link(o)
    if ratio < 1:
        d = o.modifiers.new('d', 'DECIMATE')
        d.ratio = ratio
        d.use_collapse_triangulate = True
        x = P[used][:, 0]
        if abs(x.min() + x.max()) < 1e-3:  # a middle piece stays the same left and right
            d.use_symmetry = True
            d.symmetry_axis = 'X'
    low = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(o)
    bpy.data.meshes.remove(me)
    return low


def seen(co, no, trees, reach=.05):
    """How much of these spots can be seen from outside, 0..1."""
    hit = 0
    for p, n in zip(co, no):
        n = Vector(n)
        t = n.orthogonal().normalized()
        b = n.cross(t)
        for x, y, z in ((0, 0, 1), (.7, 0, .7), (-.7, 0, .7), (0, .7, .7), (0, -.7, .7)):
            if trees.ray_cast(Vector(p) + n * .0008, t * x + b * y + n * z, reach)[3] is None:
                hit += 1
                break
    return hit / max(1, len(co))


class Figure:
    """One of the opening's figures, thinned to about `budget` triangles; `mats` maps its materials to the game's."""

    def __init__(self, file, budget, mats, share=None, split=None, tile=None, proud=None):
        names, parent, rest, src = read(file)
        self.names, self.rest = names, rest
        self.mats, self.at = stand(names, parent, rest)
        self.fine = {}
        M = np.array([np.array(self.mats[b]) for b in names])
        to = np.zeros((len(names), len(rig.BONES)))
        for i, b in enumerate(names):
            for g, k in TO_GAME[b]:
                to[i, rig.BONES.index(g)] += k
        allP = np.concatenate([v[0] for v in src.values()])
        off = np.cumsum([0] + [len(v[0]) for v in src.values()])
        everything = BVHTree.FromPolygons(allP.tolist(), np.concatenate([v[2] + o for v, o in zip(src.values(), off)]).tolist())
        rng = np.random.default_rng(1)
        pieces = []
        for m, (P, N, T, W) in src.items():
            if m not in mats:
                continue
            P = P + N * (proud or {}).get(m, 0)  # thin bands stand a little further out, or the thinned shell swallows them
            first, isl = islands(P, T)
            for t in isl:
                q = P[first][t]
                size = np.linalg.norm(q.reshape(-1, 3).max(0) - q.reshape(-1, 3).min(0))
                if size < .011:
                    continue  # screws the game never comes near enough to show
                area = .5 * np.linalg.norm(np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]), axis=1)
                pick = rng.choice(len(t), min(120, len(t)), p=area / area.sum())
                v = seen(q[pick].mean(1), np.cross(q[pick, 1] - q[pick, 0], q[pick, 2] - q[pick, 0]) / (2 * area[pick, None] + 1e-15), everything)
                if v < .02:
                    continue
                span = P[first][np.unique(t), 0]
                if abs(span.min() + span.max()) < 1e-3:
                    v *= 1.8  # breast, collar, helmet: what one looks at
                pieces.append((m, P[first], N[first], W[first], t, area.sum() ** .5 * (.25 + .75 * v) * (share or {}).get(m, 1)))
        # Bigger pieces keep more, small ones enough to stay round.
        lo, hi = 1., 1e6
        want = lambda k: [min(len(p[4]), max(20, k * p[5])) for p in pieces]
        for _ in range(50):
            mid = math.sqrt(lo * hi)
            lo, hi = (mid, hi) if sum(want(mid)) < budget else (lo, mid)
        self.floor = 0
        self.pieces = []
        for (m, P, N, W, t, _), n in zip(pieces, want(lo)):
            low = thin(P, t, n / len(t))
            for name, me in (split(self, m, low) if split else [(m, low)]):
                self.pieces.append((name, me, P, W, t))
        # Fine surfaces, standing at ease, to take the shading from.
        for m, (P, N, T, W) in src.items():
            if m not in mats:
                continue
            Q = self.pose(P, W, M)
            R = np.einsum('ni,ijk,nk->nj', W, M[:, :3, :3], N)
            R /= np.linalg.norm(R, axis=1, keepdims=True) + 1e-12
            self.fine[m] = (BVHTree.FromPolygons(Q.tolist(), T.tolist()), Q, R, T)
            self.floor = min(self.floor, Q[:, 2].min())
        self.up = Vector((0, 0, -self.floor))
        self.of = {}
        for name, me, P, W, t in self.pieces:
            used = np.unique(t)
            kd = KDTree(len(used))
            for i, u in enumerate(used):
                kd.insert(P[u], i)
            kd.balance()
            co = np.empty(len(me.vertices) * 3)
            me.vertices.foreach_get('co', co)
            co = co.reshape(-1, 3)
            w = np.zeros((len(co), len(names)))
            for i, c in enumerate(co):
                for _, j, d in kd.find_n(c, 3):
                    w[i] += W[used[j]] / (d + 1e-5)
            w /= w.sum(1, keepdims=True)
            Q = self.pose(co, w, M) + np.array(self.up)
            me.vertices.foreach_set('co', Q.ravel())
            g = w @ to
            top = np.argsort(-g, 1)[:, :2]
            a, b = np.take_along_axis(g, top, 1).T
            k = np.round(a / (a + b) * 15) * 17
            two = np.where(k < 255, top[:, 1], 0)
            me.attributes.new('blend', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', np.stack([top[:, 0], two, k], 1).ravel())
            me.materials.clear()
            o = bpy.data.objects.new(name, me)
            bpy.context.collection.objects.link(o)
            link(o, mats[name], smooth_angle=60)
            o['tile'] = (tile or {}).get(mats[name].name, 0.0)
            self.of[mats[name].name] = self.of.get(mats[name].name, []) + [name]

    @staticmethod
    def pose(P, W, M):
        return np.einsum('ni,ijk,nk->nj', W, M, np.concatenate([P, np.ones((len(P), 1))], 1))[:, :3]

    def joint(self, b):
        return self.at[b] + self.up

    def surface(self, m, p, d):
        """Where a ray meets one of the fine materials."""
        q = self.fine[m][0].ray_cast(Vector(p) - self.up, Vector(d))[0]
        return q + self.up if q else None

    def shade(self, o):
        """Corners look the way the fine surface next to them does."""
        me = o.data
        cn = [Vector(c.vector) for c in me.corner_normals]
        source = {n: [k.split('+')[0] for k in v] for n, v in self.of.items()}
        for f in me.polygons:
            name = me.materials[f.material_index].name
            keys = list(dict.fromkeys(source.get(name, [])))
            if not keys:
                continue
            c = f.center
            for li in f.loop_indices:
                p = me.vertices[me.loops[li].vertex_index].co.lerp(c, .06) - self.up
                best = None
                for k in keys:
                    # The nearest spot that faces the same way: a thin shell's other side may be nearer.
                    q, n, i, d = self.fine[k][0].find_nearest(p, .02)
                    near = [(q, n, i, d)] if q is not None and n.dot(f.normal) > .2 else self.fine[k][0].find_nearest_range(p, .015)
                    for q, n, i, d in near:
                        if n.dot(f.normal) > .2 and (best is None or d < best[0]):
                            best = (d, k, q, i)
                if best is None:
                    continue
                _, k, q, i = best
                _, Q, R, T = self.fine[k]
                a, b, e = (Vector(Q[j]) for j in T[i])
                ab, ae, ap = b - a, e - a, q - a
                d00, d01, d11, d20, d21 = ab.dot(ab), ab.dot(ae), ae.dot(ae), ap.dot(ab), ap.dot(ae)
                den = d00 * d11 - d01 * d01
                if abs(den) < 1e-18:
                    continue
                v, w = (d11 * d20 - d01 * d21) / den, (d00 * d21 - d01 * d20) / den
                n = Vector(R[T[i][0]]) * (1 - v - w) + Vector(R[T[i][1]]) * v + Vector(R[T[i][2]]) * w
                if n.dot(f.normal) > .1:
                    cn[li] = n.normalized()
        # Corners of one vertex that nearly agree share one direction: smoother, and far fewer vertices to store.
        around = {}
        for li, l in enumerate(me.loops):
            around.setdefault(l.vertex_index, []).append(li)
        for ls in around.values():
            while ls:
                n = cn[ls[0]]
                same = [li for li in ls if cn[li].dot(n) > .85]
                mean = sum((cn[li] for li in same), Vector()).normalized()
                for li in same:
                    cn[li] = mean
                ls = [li for li in ls if li not in same]
        me.normals_split_custom_set(cn)
        return o


def cut(me, name, other, planes, inside):
    """Cut a mesh along planes (point, normal, reach) and give the faces `inside` picks to another material."""
    bm = bmesh.new()
    bm.from_mesh(me)
    for p, n, near in planes:
        geom = [f for f in bm.faces if near(f.calc_center_median())]
        geom += list({e for f in geom for e in f.edges}) + list({v for f in geom for v in f.verts})
        bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-4, plane_co=p, plane_no=n)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    out = []
    for key, keep in ((name, False), (other, True)):
        b = bm.copy()
        bmesh.ops.delete(b, geom=[f for f in b.faces if bool(inside(f.calc_center_median())) != keep], context='FACES')
        q = bpy.data.meshes.new(key)
        b.to_mesh(q)
        b.free()
        if len(q.polygons):
            out.append((key, q))
    bm.free()
    bpy.data.meshes.remove(me)
    return out
