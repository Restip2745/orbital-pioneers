"""
Orbital Dawn: the skeleton and motions the astronaut and the robot share.

Both have the same bones (named <Model>_<Bone> in the file, e.g. Robot_Hand_R)
with their own joint positions. Bones rest unrotated: a pose is a turn of each
bone about its joint, in Blender axes (X to the figure's left, -Y forward, Z up):
    +rx  leans the trunk or nods the head forward, swings a limb back
    -rx  swings a limb forward, bends an elbow
Legs are solved from where the ankles should be, so feet stay on the ground.

Motions are sampled at RATE and written as clips named <Model>_<Action>. They
play in place; Walk and Run cover the ground at SPEED (m/s), which the game
matches when it moves the figure.
"""

import math

from mathutils import Euler, Matrix, Vector

RATE = 20
SPEED = {'Walk': 1.2, 'Run': 2.6}

PARENT = {'Hips': None, 'Chest': 'Hips', 'Head': 'Chest'}
for _s in 'LR':
    PARENT.update({f'UpperArm_{_s}': 'Chest', f'Forearm_{_s}': f'UpperArm_{_s}', f'Hand_{_s}': f'Forearm_{_s}',
                   f'Thigh_{_s}': 'Hips', f'Shin_{_s}': f'Thigh_{_s}', f'Foot_{_s}': f'Shin_{_s}'})
BONES = list(PARENT)


def skeleton(hips, chest, head, shoulder, elbow, wrist, thigh, knee, ankle):
    """Joint positions; limbs are given for the left (+X) side and mirrored."""
    out = {'Hips': Vector(hips), 'Chest': Vector(chest), 'Head': Vector(head)}
    for s, sx in (('L', 1), ('R', -1)):
        for n, p in (('UpperArm', shoulder), ('Forearm', elbow), ('Hand', wrist), ('Thigh', thigh), ('Shin', knee), ('Foot', ankle)):
            out[f'{n}_{s}'] = Vector((p[0] * sx, p[1], p[2]))
    return out


def solve(rest, pose):
    """
    Pose → {bone: (location, quaternion)} local to the parent. `pose` maps bones to (rx, ry, rz)
    in degrees, 'move' to the pelvis offset, and 'ankle_L'/'ankle_R' to (y, z, foot pitch):
    where that ankle should be, relative to its resting place.
    """
    D = math.radians
    rot = {b: Euler([D(v) for v in pose.get(b, (0, 0, 0))], 'XYZ') for b in BONES}
    move = Vector(pose.get('move', (0, 0, 0)))
    hip_rx = rot['Hips'].x
    for s in 'LR':
        dy, dz, pitch = pose.get(f'ankle_{s}', (0, 0, 0))
        T, K, A = rest[f'Thigh_{s}'], rest[f'Shin_{s}'], rest[f'Foot_{s}']
        r = rot['Hips'].to_matrix()
        H = rest['Hips'] + move + r @ (T - rest['Hips'])
        ty, tz = A.y + dy, A.z + dz
        a, b = (K - T).length, (A - K).length
        d = min(a + b - 1e-4, math.hypot(ty - H.y, tz - H.z))
        phi = math.atan2(ty - H.y, H.z - tz)
        al = math.acos(max(-1, min(1, (a * a + d * d - b * b) / (2 * a * d))))
        kn = math.pi - math.acos(max(-1, min(1, (a * a + b * b - d * d) / (2 * a * b))))
        th = phi - al - hip_rx
        # The leg cancels the pelvis's tilt and turn, so the foot keeps pointing ahead.
        splay = pose.get(f'splay_{s}', 0)
        rot[f'Thigh_{s}'] = Euler((th, -rot['Hips'].y + D(splay), -rot['Hips'].z), 'XYZ')
        rot[f'Shin_{s}'] = Euler((kn, 0, 0), 'XYZ')
        rot[f'Foot_{s}'] = Euler((D(pitch) - th - kn - hip_rx, -D(splay), 0), 'XYZ')
    out = {}
    for b in BONES:
        p = PARENT[b]
        loc = rest[b] - (rest[p] if p else Vector((0, 0, 0)))
        out[b] = (loc + (move if not p else Vector((0, 0, 0))), rot[b].to_quaternion())
    return out


def matrices(rest, local):
    """Skinning matrix of each bone: resting place → posed place."""
    world = {}
    for b in BONES:
        loc, q = local[b]
        m = Matrix.Translation(loc) @ q.to_matrix().to_4x4()
        world[b] = world[PARENT[b]] @ m if PARENT[b] else m
    return {b: world[b] @ Matrix.Translation(-rest[b]) for b in BONES}


# ── motions: each is (length in seconds, function of time) ────────────────

S, C, TAU = math.sin, math.cos, math.tau


def ease(x):
    x = max(0.0, min(1.0, x))
    return x * x * (3 - 2 * x)


def lerp(a, b, k):
    if isinstance(a, (int, float)):
        return a + (b - a) * k
    return tuple(p + (q - p) * k for p, q in zip(a, b))


def mix(a, b, k):
    """Blend two poses."""
    zero = lambda v: 0 if isinstance(v, (int, float)) else (0,) * len(v)
    return {n: lerp(a.get(n, zero(b.get(n, a.get(n)))), b.get(n, zero(a.get(n, b.get(n)))), k) for n in {**a, **b}}


def arms(ul=(0, 0, 0), fl=(0, 0, 0), hl=(0, 0, 0), ur=(0, 0, 0), fr=(0, 0, 0), hr=(0, 0, 0)):
    return {'UpperArm_L': ul, 'Forearm_L': fl, 'Hand_L': hl, 'UpperArm_R': ur, 'Forearm_R': fr, 'Hand_R': hr}


def stand(b=0.0, w=0.0):
    """Relaxed stance; b = breath -1..1, w = weight shift -1..1."""
    return {'move': (0.012 * w, 0, -0.014 + 0.002 * b), 'Hips': (0, 1.2 * w, 0), 'Chest': (1.0 + 0.9 * b, -1.6 * w, 0.8 * w), 'Head': (1 - 0.6 * b, 0.4 * w, 0),
            'splay_L': -2, 'splay_R': 2,
            **arms((2 + 1.0 * b, -1.0 - 0.6 * b, 0), (-4 - 1.5 * b, 0, 0), (0, 0, 0), (2 - 0.8 * b, 1.0 + 0.6 * b, 0), (-5 + 1.2 * b, 0, 0))}


def idle(T=4.8):
    return T, lambda t: mix(stand(S(TAU * t * 2 / T), S(TAU * t / T)), {'Head': (0, 0, 5 * S(TAU * t / T + 0.7))}, 0.35)


def gait(T, speed, duty, lift, drop, bob, arm, elbow, lean, heavy=1.0, toe=34, heel=16):
    """Walking or running on the spot: while a foot is down it slides back at `speed`."""
    L = speed * duty * T

    def foot(p):
        p %= 1.0
        if p < duty:
            u = p / duty
            y = -L / 2 + L * u
            strike = 1 - ease(u / 0.16)
            off = ease((u - 0.62) / 0.38)
            return y, 0.030 * strike + 0.075 * off * toe / 34, -heel * strike + toe * off
        u = (p - duty) / (1 - duty)
        y = L / 2 - L * ease(u)
        up = S(math.pi * min(1, u ** 0.85))
        return y, lift * up + 0.075 * toe / 34 * (1 - ease(u / 0.6)) + 0.030 * ease((u - 0.7) / 0.3), toe * (1 - ease(u / 0.7)) + 8 * up - heel * ease((u - 0.55) / 0.45)

    def f(t):
        p = t / T
        a = C(TAU * p)          # left foot is forward at p = 0
        k = C(2 * TAU * (p - 0.10))
        return {'move': (0.018 * heavy * S(TAU * p), 0, -drop - bob * k), 'Hips': (lean * 0.35, 2.5 * heavy * S(TAU * p), -5 * a), 'Chest': (lean * 0.65, -2.5 * heavy * S(TAU * p), 11 * a), 'Head': (-lean * 0.6 + 0.8 * k, 0, -6 * a),
                'ankle_L': foot(p), 'ankle_R': foot(p + 0.5),
                **arms((arm * a, -3, 0), (-elbow - arm * 0.35 * (1 - a) / 2 * 1.2, 0, 0), (0, 0, 0), (-arm * a, 3, 0), (-elbow - arm * 0.35 * (1 + a) / 2 * 1.2, 0, 0))}
    return T, f


def point():
    up = {'Chest': (-2, 0, -14), 'Head': (-3, 0, 6), 'move': (0.02, 0, -0.016), 'splay_L': -2, 'splay_R': 2,
          **arms((4, -3, 0), (-8, 0, 0), (0, 0, 0), (-88, 6, -8), (30, 0, 0), (4, 0, 0))}

    def f(t):
        k = ease(t / 0.55) * (1 - ease((t - 1.45) / 0.55))
        p = mix(stand(), up, k)
        w = ease((t - 0.5) / 0.15) * (1 - ease((t - 1.35) / 0.15))
        p['UpperArm_R'] = lerp(p['UpperArm_R'], (p['UpperArm_R'][0] - 3 * S(TAU * 2.2 * t), p['UpperArm_R'][1], p['UpperArm_R'][2] + 5 * S(TAU * 1.1 * t)), w)
        return p
    return 2.0, f


def talk(T=4.0):
    def f(t):
        a, b = S(TAU * t / T), S(TAU * t * 2 / T + 0.6)
        c = S(TAU * t * 3 / T + 1.2)
        p = stand(b * 0.6, a * 0.8)
        p.update(arms((-16 - 9 * b, -7 - 4 * a, 0), (-52 - 15 * c, 0, -12 - 9 * b), (6 * c, 0, 0),
                      (-8 - 9 * a, 6 + 3 * b, 0), (-36 - 20 * max(0, a), 0, 10 + 9 * a), (5 * b, 0, 0)))
        p['Chest'] = (2 + b, 0, 5 * a)
        p['Head'] = (2 + 4 * c, 1.5 * a, 7 * a)
        return p
    return T, f


def kneel():
    down = {'move': (0, 0.0, -0.405), 'Hips': (6, 0, 0), 'Chest': (17, 0, 9), 'Head': (17, 0, -6),
            'ankle_L': (-0.36, 0, 0), 'ankle_R': (0.36, 0.035, 62), 'splay_L': -5, 'splay_R': 5,
            **arms((-34, -10, 0), (-34, 0, -18), (10, 0, 0), (-40, 4, 0), (-6, 0, 6), (12, 0, 0))}

    def f(t):
        k = ease(t / 1.15)
        p = mix(stand(), down, k)
        # The front foot steps out first, lifted; then the body comes down onto the back knee.
        s = ease(t / 0.55)
        p['ankle_L'] = (-0.36 * s, 0.07 * S(math.pi * s) * (1 - k * 0.3), -8 * S(math.pi * s))
        r = ease((t - 0.25) / 0.8)
        p['ankle_R'] = (0.36 * r, 0.035 * r + 0.05 * S(math.pi * r), 62 * r)
        sw = ease((t - 1.1) / 0.3) * S(TAU * (t - 1.1) / 1.4) * (1 - ease((t - 2.1) / 0.4))
        p['UpperArm_R'] = (p['UpperArm_R'][0], p['UpperArm_R'][1] + 7 * sw, p['UpperArm_R'][2])
        p['Head'] = (p['Head'][0], p['Head'][1], p['Head'][2] - 5 * sw)
        return p
    return 2.5, f


def weld(T=3.0):
    def f(t):
        a = S(TAU * t / T)
        j = S(TAU * t * 9 / T) * 0.5 + S(TAU * t * 14 / T) * 0.35
        return {'move': (0, 0.02, -0.050), 'Hips': (5, 0, 0), 'Chest': (13 + 0.5 * a, 0, 5 + 2 * a), 'Head': (13 + a, 5, -3 - a), 'splay_L': -5, 'splay_R': 5,
                'ankle_L': (-0.12, 0, 0), 'ankle_R': (0.12, 0, 0),
                **arms((-44 + a, 8, 0), (-58 - a, 0, -24), (10, 0, 0), (-50 - 3 * a + j * 0.5, -4, 0), (-46 + 3 * a - j, 0, 18 + 4 * a), (8 + j, 0, 0))}
    return T, f


def scan(T=6.0):
    def f(t):
        # Look left, dwell, look right, dwell; the chest follows a little.
        p = t / T
        sw = lambda q: ease((q - 0.05) / 0.17) - 2 * ease((q - 0.37) / 0.26) + ease((q - 0.78) / 0.17)
        k, late = sw(p), sw(max(0, p - 0.03))
        b = S(TAU * 2 * p)
        q = stand(b * 0.5, 0)
        q['Head'] = (3 + 4 * S(TAU * 4 * p) * abs(k), 0, 48 * k)
        q['Chest'] = (1.5, 0, 13 * late)
        q.update(arms((3, -3, 0), (-12, 0, 0), (0, 0, 0), (-20, 4, 0), (-60 + 5 * b, 0, 14), (0, 0, 0)))
        return q
    return T, f


def work(T=3.6):
    low = {'move': (0, 0.07, -0.17), 'Hips': (16, 0, 0), 'Chest': (24, 0, 0), 'Head': (4, 0, 0), 'splay_L': -5, 'splay_R': 5,
           **arms((-52, 5, 0), (6, 0, -8), (4, 0, 0), (-52, -5, 0), (6, 0, 8), (4, 0, 0))}
    high = {'move': (0, 0, -0.020), 'Hips': (0, 0, 0), 'Chest': (-2, 0, 0), 'Head': (-4, 0, 0), 'splay_L': -5, 'splay_R': 5,
            **arms((-72, 5, 0), (-30, 0, -8), (12, 0, 0), (-72, -5, 0), (-30, 0, 8), (12, 0, 0))}

    def f(t):
        p = t / T
        k = ease((p - 0.08) / 0.34) - ease((p - 0.58) / 0.34)
        q = mix(low, high, k)
        turn = S(TAU * p) ** 2 * k
        q['Chest'] = (q['Chest'][0], 0, 10 * turn * (1 if p < 0.5 else -1))
        return q
    return T, f


ASTRONAUT = {
    'Idle': idle(), 'Walk': gait(1.0, SPEED['Walk'], 0.60, 0.075, 0.045, 0.014, 20, 12, 4),
    'Run': gait(0.66, SPEED['Run'], 0.36, 0.17, 0.055, 0.030, 34, 58, 13, toe=44, heel=8),
    'Point': point(), 'Talk': talk(), 'Kneel': kneel(), 'Weld': weld(),
}
ROBOT = {
    'Idle': idle(6.0), 'Walk': gait(1.0, SPEED['Walk'], 0.62, 0.060, 0.050, 0.010, 15, 18, 2, heavy=1.5, toe=26, heel=12),
    'Scan': scan(), 'Work': work(),
}


def sample(rest, motion):
    """(times, {bone: [(location, quaternion)]}) with neighbouring quaternions on the same side."""
    T, f = motion
    n = max(2, round(T * RATE))
    times = [T * k / n for k in range(n + 1)]
    out = {b: [] for b in BONES}
    for t in times:
        for b, (loc, q) in solve(rest, f(t)).items():
            if out[b] and out[b][-1][1].dot(q) < 0:
                q = -q
            out[b].append((loc, q))
    return times, out
