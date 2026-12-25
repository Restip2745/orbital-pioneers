"""
Orbital Dawn: the field team (EVA crew member, humanoid robot) and the survey rover.

Run headless (from the repo root):

    "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --factory-startup --python tools/blender/crew.py

Outputs:
    src/models/crew.glb.gz    root meshes: "Astronaut", "Robot" and "Rover"
    docs/models/crew_*.png    preview renders

Model contract: sizes in metres (astronaut and robot ~1.85 m, rover ~1.5 m tall),
base at y = 0, up +Y, front toward +Z (Blender: up +Z, front -Y).
They are seen from hundreds of metres up in the field and close up in event
scenes. Astronaut and robot are light versions of the opening's figures
(public/hero/suit.glb.gz and robot.glb.gz, see hero_lite.py): change those first,
then run this again.
"""

import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from common import *  # noqa: E402,F403
import rig  # noqa: E402
from hero_lite import Figure, cut  # noqa: E402

M = {}
# Triangles each figure may use, and its (joints, motions), filled in as it is built.
BUDGET = {'Astronaut': 18500, 'Robot': 19500}
RIGS = {}


def make_materials():
    M['suit'] = mat('SuitCloth', srgb(0xdcdad4), metal=0.0, rough=0.9)
    M['shell'] = mat('White', srgb(0xeceae5), metal=0.0, rough=0.45)
    M['suitDark'] = mat('SuitDark', srgb(0x4a4d53), metal=0.2, rough=0.6)
    M['joint'] = mat('Dark', srgb(0x2b2e33), metal=0.6, rough=0.45)
    M['steel'] = mat('Steel', srgb(0xa8adb2), metal=0.9, rough=0.35)
    M['stripe'] = mat('Stripe', srgb(0xe07020), metal=0.0, rough=0.5)
    # The figures' own surfaces: painted shells and suit cloth are plain (no texture: no plating, no grit), woven covers have a fine grain.
    M['plain'] = mat('Shell', srgb(0xe9e8e4), metal=0.0, rough=0.5)
    M['botGrey'] = mat('BotGrey', srgb(0x86898d), metal=0.1, rough=0.55)
    M['botDark'] = mat('BotDark', srgb(0x35383c), metal=0.2, rough=0.55)
    M['weave'] = mat('Weave', srgb(0x3a3c40), metal=0.0, rough=0.85)
    M['suitGrey'] = mat('SuitGrey', srgb(0x9a9c9f), metal=0.0, rough=0.85)
    M['yellow'] = mat('Yellow', srgb(0xe6b31e), metal=0.1, rough=0.5)
    M['blue'] = mat('PumpBlue', srgb(0x2b5f8f), metal=0.2, rough=0.5)
    M['red'] = mat('RedPaint', srgb(0xa8281c), metal=0.1, rough=0.5)
    M['foil'] = mat('Foil', srgb(0xc99a3c), metal=1.0, rough=0.28)
    M['visor'] = mat('Visor', srgb(0xb08a3a), metal=1.0, rough=0.12)
    M['screen'] = mat('FaceScreen', srgb(0x0b1114), metal=0.2, rough=0.12)
    M['face'] = mat('FaceGlow', srgb(0x301a08), rough=0.4, emit=srgb(0xffb02e), emit_strength=5.0)
    M['lamp'] = mat('Lamp', srgb(0x302818), rough=0.4, emit=srgb(0xfff0c8), emit_strength=6.0)
    M['body'] = mat('RoverBody', srgb(0xcfd2d4), metal=0.3, rough=0.5)
    M['wheel'] = mat('Wheel', srgb(0x55585c), metal=0.8, rough=0.55)
    M['panel'] = mat('Panel', srgb(0x1b2a52), metal=0.5, rough=0.3)
    M['eye'] = mat('Eye', srgb(0x0a1a20), rough=0.3, emit=srgb(0x7fe3ff), emit_strength=5.0)
    M['beacon'] = mat('Beacon', srgb(0x301a08), rough=0.4, emit=srgb(0xffb040), emit_strength=6.0)


# ── shapes ────────────────────────────────────────────────────────────────

def limb(name, a, b, prof, m, sides=16, flat=1.0):
    """Turned shape from a to b; `prof` is (radius, 0..1 along) pairs. `flat` squashes it front to back."""
    a, b = Vector(a), Vector(b)
    d = b - a
    L = d.length
    o = lathe(name, [(r, t * L) for r, t in prof], sides)
    q = d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    o.matrix_basis = Matrix.Translation(a) @ q @ Matrix.Diagonal((1, flat, 1, 1))
    return link(o, m, smooth_angle=55)


def slabby(name, size, loc, m, bevel=0.03, rot=(0, 0, 0), top=(1, 1), seg=2, bottom=(1, 1)):
    """Box with bevelled edges, its top and bottom faces scaled: armour plates, torsos, packs."""
    o = box(name, size, loc, rot)
    for v in o.data.vertices:
        k = top if v.co.z > 0 else bottom
        v.co.x *= k[0]
        v.co.y *= k[1]
    return link(o, m, bevel=bevel, segments=seg, smooth_angle=30)


def disc(name, r, h, loc, out, m, sides=16, bevel=0.0, r2=None):
    o = cyl(name, r, h, sides, r2=r2)
    o.matrix_basis = Matrix.Translation(loc) @ Vector(out).to_track_quat('Z', 'Y').to_matrix().to_4x4()
    return link(o, m, bevel=bevel)


def side_of(sx):
    return 'L' if sx > 0 else 'R'


def mirrored(fn):
    for sx in (-1, 1):
        fn(sx)


def build_astronaut():
    """The opening's pressure suit: thick cloth, grey where it bends, hard helmet and boots, a chest unit."""
    start = len(PARTS)

    def grey(fig, m, me):
        """The suit's cloth is grey at the elbows, knees, hips and waist: cut it there."""
        if m != 'suit':
            return [(m, me)]
        J = fig.rest
        planes, zones = [], []
        for s in 'LR':
            U, F, W = (J[f'{b}_{s}'] for b in ('UpperArm', 'Forearm', 'Hand'))
            T, K, A = (J[f'{b}_{s}'] for b in ('Thigh', 'Shin', 'Foot'))
            for c, up, down, r, a, b in ((F, U, W, .13, .065, .06), (K, T, A, .17, .08, .075)):
                da, db = (up - c).normalized(), (down - c).normalized()
                near = lambda p, c=c, r=r: (p - c).length < r
                planes += [(c + da * a, da, near), (c + db * b, db, near)]
                zones.append(lambda p, c=c, r=r, da=da, db=db, a=a, b=b: (p - c).length < r and (p - c).dot(da) < a and (p - c).dot(db) < b)
        z = J['Spine1'].z + .06
        near = lambda p: abs(p.z - z) < .12 and abs(p.x) < .24
        planes += [(Vector((0, 0, z + k)), Vector((0, 0, 1)), near) for k in (-.05, .05)]
        zones.append(lambda p: abs(p.z - z) < .05 and abs(p.x) < .24)
        return cut(me, 'suit', 'suit+grey', planes, lambda p: any(f(p) for f in zones))
    fig = Figure('suit.glb.gz', BUDGET['Astronaut'], {
        'suit': M['suit'], 'suit+grey': M['suitGrey'], 'cloth': M['suit'], 'white': M['plain'], 'grey': M['botGrey'], 'dark': M['botDark'], 'rubber': M['weave'], 'glove': M['weave'],
        'visor': M['visor'], 'steel': M['steel'], 'metal': M['steel'], 'accent': M['stripe'], 'red': M['red'], 'blue': M['blue'], 'lamp': M['lamp'], 'cold': M['eye'],
    }, share={'white': 1.8, 'accent': 1.5, 'dark': .7, 'rubber': .7, 'grey': .8}, split=grey, tile={M['weave'].name: .2})
    RIGS['Astronaut'] = (fig_rest(fig), rig.ASTRONAUT)
    return fig.shade(join(PARTS[start:], 'Astronaut', rig.BONES))


def build_robot():
    """The opening's robot: smooth white shells over bare actuators, woven covers at the neck and waist, a flat pack."""
    start = len(PARTS)
    fig = Figure('robot.glb.gz', BUDGET['Robot'], {
        'white': M['plain'], 'grey': M['botGrey'], 'dark': M['botDark'], 'seat': M['weave'], 'rubber': M['weave'], 'metal': M['steel'], 'steel': M['steel'],
        'foil': M['foil'], 'yellow': M['yellow'], 'orange': M['stripe'], 'face': M['screen'],
    }, share={'white': 2.4, 'orange': 2.5, 'dark': .6, 'seat': .7, 'rubber': .6}, tile={M['weave'].name: .2}, proud={'orange': .0016})
    use_bone('Head')
    # The smiling face of the portraits, drawn in light on the screen.
    c = fig.joint('Head') + Vector((0, -.02, .082))

    def line(pts, r):
        out = []
        for x, z in pts:
            q = fig.surface('face', (c.x + x, c.y - .3, c.z + z), (0, 1, 0))
            out.append(q + Vector((0, -.0012, 0)))
        sweep('Face', out, r, M['face'], 5, bend=.004)
    for u in (-1, 1):
        line([(u * .031 + .0150 * math.cos(a), .010 + .0165 * math.sin(a)) for a in (3.05, 2.4, 1.85, 1.29, .74, .09)], .0032)
    line([(.017 * math.cos(a), -.028 + .011 * math.sin(a)) for a in (3.3, 3.9, 4.45, 4.98, 5.52, 6.12)], .0030)
    use_bone()
    RIGS['Robot'] = (fig_rest(fig), rig.ROBOT)
    return fig.shade(join(PARTS[start:], 'Robot', rig.BONES))


def fig_rest(fig):
    """The game's joints on a figure of the opening."""
    J = fig.joint
    neck = (J('Neck') + J('Head')) / 2
    out = {'Hips': J('Hips'), 'Chest': (J('Spine1') + J('Spine2')) / 2, 'Head': Vector((0, neck.y, neck.z))}
    for s in 'LR':
        out.update({f'{b}_{s}': J(f'{b}_{s}') for b in ('UpperArm', 'Forearm', 'Hand', 'Thigh', 'Shin', 'Foot')})
    return {b: out[b] for b in rig.BONES}


def build_rover():
    use_bone()
    start = len(PARTS)
    J, S = M['joint'], M['steel']
    wz = 0.19
    for sx in (-1, 1):
        for k, y in enumerate((-0.48, 0.0, 0.48)):
            x = sx * 0.52
            # Machined wheel: thin tyre with grousers, curved spokes, drive hub, steering column.
            prof = [(0.178, -0.075), (0.185, -0.060), (0.187, 0.0), (0.185, 0.060), (0.178, 0.075), (0.168, 0.072), (0.174, 0.0), (0.168, -0.072)]
            o = lathe('Tyre', prof + prof[:1], 28, cap_top=False, cap_bottom=False)
            o.matrix_basis = Matrix.Translation((x, y, wz)) @ Matrix.Rotation(math.pi / 2, 4, 'Y')
            link(o, M['wheel'], smooth_angle=40)
            for g in range(24):
                a = g / 24 * math.tau
                link(box('Grouser', (0.146, 0.007, 0.010), (x, y + 0.186 * math.sin(a), wz + 0.186 * math.cos(a)), (-a, 0, 0)), M['wheel'])
            for g in range(8):
                a = g / 8 * math.tau
                p = [(x + sx * 0.030, y + q * math.sin(a + t), wz + q * math.cos(a + t)) for q, t in ((0.055, 0), (0.105, 0.18), (0.150, 0.10), (0.174, 0))]
                sweep('Spoke', p, 0.007, S, 4, bend=0.02)
            disc('Hub', 0.060, 0.090, (x + sx * 0.020, y, wz), (1, 0, 0), M['body'], 18, 0.008)
            disc('HubCap', 0.032, 0.110, (x + sx * 0.022, y, wz), (1, 0, 0), J, 12, 0.004)
            disc('Motor', 0.044, 0.090, (x - sx * 0.070, y, wz), (1, 0, 0), S, 14, 0.005)
            if k != 1:
                disc('Steer', 0.036, 0.110, (sx * 0.43, y, wz + 0.215), (0, 0, 1), M['body'], 14, 0.005)
                limb('SteerArm', (sx * 0.43, y, wz + 0.170), (sx * 0.44, y, wz), [(0.022, 0), (0.022, 1)], S, 10)
        # Rocker-bogie: tubes with knuckles at the joints.
        X = sx * 0.43
        piv, bog = (X, 0.06, 0.475), (X, 0.24, 0.385)
        for a, b in (((X, -0.48, wz + 0.225), piv), (piv, bog), (bog, (X, 0.0, wz + 0.06)), ((X, 0.0, wz + 0.06), (X, 0.0, wz)), (bog, (X, 0.48, wz + 0.225))):
            limb('Boom', a, b, [(0.024, 0), (0.024, 1)], S, 12)
        for p in (piv, bog, (X, 0.0, wz + 0.06)):
            disc('Pivot', 0.042, 0.066, p, (1, 0, 0), J, 16, 0.006)
    # Warm electronics box with service panels, insulation belly and cabling.
    slabby('Chassis', (0.72, 1.12, 0.24), (0, 0, 0.505), M['body'], 0.030)
    slabby('Belly', (0.62, 1.00, 0.05), (0, 0, 0.372), M['foil'], 0.012, seg=1)
    link(box('Stripe', (0.728, 0.075, 0.246), (0, -0.36, 0.505)), M['stripe'], bevel=0.028)
    for sx in (-1, 1):
        for k in range(3):
            link(box('SidePanel', (0.010, 0.205, 0.140), (sx * 0.361, -0.165 + k * 0.235, 0.510)), M['shell'] if k != 1 else J, bevel=0.004)
            for u in (-1, 1):
                for w in (-1, 1):
                    disc('Screw', 0.008, 0.006, (sx * 0.367, -0.165 + k * 0.235 + u * 0.085, 0.510 + w * 0.054), (sx, 0, 0), S, 6)
        for w in range(3):
            link(box('Louvre', (0.012, 0.150, 0.012), (sx * 0.367, 0.07, 0.480 + w * 0.030), (0, sx * 0.5, 0)), S)
        link(box('Lamp', (0.070, 0.012, 0.045), (sx * 0.24, -0.566, 0.535)), M['lamp'], bevel=0.003)
        link(box('LampRim', (0.092, 0.014, 0.066), (sx * 0.24, -0.561, 0.535)), J, bevel=0.004)
        disc('HazCam', 0.018, 0.030, (sx * 0.08, -0.570, 0.560), (0, -1, -0.2), J, 12)
        disc('HazEye', 0.011, 0.034, (sx * 0.08, -0.572, 0.560), (0, -1, -0.2), M['eye'], 10)
    # Solar deck in framed panels, hinged side wings, dust-wiper rail.
    link(box('Deck', (0.80, 1.06, 0.022), (0, 0.06, 0.640)), J, bevel=0.005)
    for i in range(3):
        for j in range(3):
            link(box('Cells', (0.250, 0.250, 0.010), (-0.262 + i * 0.262, -0.10 + j * 0.262, 0.6555)), M['panel'])
    for sx in (-1, 1):
        with placed(matrix=Matrix.Translation((sx * 0.405, 0.16, 0.648)) @ Matrix.Rotation(-sx * 0.20, 4, 'Y')):
            link(box('WingBack', (0.190, 0.780, 0.012), (sx * 0.105, 0, 0)), M['body'], bevel=0.003)
            for j in range(3):
                link(box('WingCells', (0.170, 0.240, 0.006), (sx * 0.105, -0.252 + j * 0.252, 0.008)), M['panel'])
            for j in (-1, 1):
                disc('WingHinge', 0.013, 0.080, (0, j * 0.26, 0), (0, 1, 0), S, 10)
    # Sensor mast: jointed neck, camera head with stereo eyes and a laser window.
    disc('MastBase', 0.060, 0.050, (0, -0.42, 0.655), (0, 0, 1), J, 18, 0.006)
    limb('Mast', (0, -0.42, 0.66), (0, -0.42, 1.27), [(0.036, 0), (0.030, 0.05), (0.030, 0.94), (0.038, 0.95), (0.038, 1)], M['body'], 16)
    for z in (0.82, 1.02):
        limb('MastBand', (0, -0.42, z), (0, -0.42, z + 0.022), [(0.0315, 0), (0.035, 0.3), (0.035, 0.7), (0.0315, 1)], J, 16)
    sweep('MastCable', [(0.030, -0.395, 0.66), (0.045, -0.385, 0.90), (0.038, -0.390, 1.20), (0.06, -0.40, 1.34)], 0.009, J, 6, bend=0.05)
    slabby('Head', (0.310, 0.150, 0.130), (0, -0.425, 1.375), M['body'], 0.022, top=(0.94, 0.9))
    disc('HeadPivot', 0.040, 0.050, (0, -0.42, 1.295), (0, 0, 1), J, 14, 0.004)
    for sx in (-1, 1):
        link(box('EyeBox', (0.082, 0.030, 0.078), (sx * 0.095, -0.500, 1.378)), J, bevel=0.008)
        disc('Eye', 0.024, 0.014, (sx * 0.095, -0.517, 1.378), (0, -1, 0), M['eye'], 16)
        disc('EyeRim', 0.030, 0.008, (sx * 0.095, -0.515, 1.378), (0, -1, 0), S, 16)
    disc('Laser', 0.036, 0.040, (0, -0.500, 1.385), (0, -1, 0), S, 18, 0.004)
    disc('LaserGlass', 0.026, 0.044, (0, -0.500, 1.385), (0, -1, 0), J, 16)
    # Robot arm with a turret of tools, sample carousel, drill.
    P = [(0.20, -0.585, 0.470), (0.30, -0.80, 0.560), (0.24, -0.93, 0.270), (0.235, -0.935, 0.200)]
    slabby('ArmBase', (0.120, 0.070, 0.110), (0.20, -0.575, 0.470), J, 0.012, seg=1)
    for a, b, r in ((P[0], P[1], 0.026), (P[1], P[2], 0.022)):
        limb('Arm', a, b, [(r, 0), (r, 1)], M['body'], 12)
    for p in P[:3]:
        disc('ArmJoint', 0.040, 0.076, p, (1, 0, 0), J, 16, 0.006)
    disc('Turret', 0.062, 0.060, P[3], (0, 0, 1), S, 16, 0.006)
    for k, m in enumerate((M['stripe'], M['body'], M['foil'])):
        a = k / 3 * math.tau
        slabby('Tool', (0.062, 0.062, 0.090), (P[3][0] + 0.070 * math.cos(a), P[3][1] + 0.070 * math.sin(a), 0.190), m, 0.010, seg=1)
    limb('Drill', (0.235, -0.935, 0.170), (0.235, -0.935, 0.030), [(0.020, 0), (0.020, 0.65), (0.013, 0.7), (0.003, 1)], S, 12)
    # Dish, aerial, power source at the back, beacon, sample tubes on the deck.
    limb('DishPost', (-0.26, 0.42, 0.65), (-0.26, 0.42, 0.80), [(0.018, 0), (0.014, 1)], S, 10)
    with placed(matrix=Matrix.Translation((-0.26, 0.42, 0.82)) @ Matrix.Rotation(0.6, 4, 'X')):
        link(lathe('Dish', [(0.004, 0.0), (0.05, 0.007), (0.10, 0.028), (0.135, 0.052), (0.135, 0.045), (0.10, 0.018), (0.05, -0.003), (0.004, -0.010)], 24, cap_top=False, cap_bottom=False), M['shell'], smooth_angle=50)
        limb('DishFeed', (0, 0, 0), (0, 0, 0.085), [(0.006, 0), (0.006, 0.7), (0.014, 0.72), (0.010, 1)], S, 8)
    limb('RTG', (0, 0.60, 0.55), (0, 0.80, 0.66), [(0.085, 0), (0.092, 0.1), (0.092, 0.9), (0.070, 1)], J, 16)
    with placed(matrix=Matrix.Translation((0, 0.70, 0.605)) @ Vector((0, 0.2, 0.11)).to_track_quat('Z', 'Y').to_matrix().to_4x4()):
        for k in range(8):
            a = k / 8 * math.tau
            link(box('RTGFin', (0.060, 0.006, 0.180), (0.118 * math.cos(a), 0.118 * math.sin(a), 0), (0, 0, a)), M['shell'])
    limb('Aerial', (0.30, 0.50, 0.65), (0.30, 0.50, 1.05), [(0.012, 0), (0.007, 0.1), (0.005, 1)], J, 6)
    disc('BeaconBase', 0.030, 0.030, (0.30, 0.38, 0.665), (0, 0, 1), J, 12)
    link(sphere('Beacon', 0.030, (0.30, 0.38, 0.690), 12, 7), M['beacon'])
    return join(PARTS[start:], 'Rover')


def posed(src, action, t):
    """A copy of a figure frozen in a motion, for the previews."""
    rest, motions = RIGS[src.name.split('.')[0]]
    mats = rig.matrices(rest, rig.solve(rest, motions[action][1](t)))
    o = src.copy()
    o.data = src.data.copy()
    one, two, share = (o.data.attributes[n].data for n in ('bone', 'bone2', 'weight'))
    for k, v in enumerate(o.data.vertices):
        w = share[k].value / 255
        v.co = (mats[rig.BONES[one[k].value]] @ v.co) * w + (mats[rig.BONES[two[k].value]] @ v.co) * (1 - w)
    bpy.context.collection.objects.link(o)
    return o


def main():
    reset()
    configure(tile=0.55, ao=0.16, ground=True, dust=0.35, split=0.0, wire=0.0)
    make_materials()
    configure(keep=True)
    astro = build_astronaut()
    robot = build_robot()
    configure(keep=False)
    rover = build_rover()
    export_glb([astro, robot, rover], 'crew.glb', RIGS)
    if not DO_RENDER:
        return
    # Previews: side by side for detail, then a group at game-like distance.
    astro.location = (-1.25, 0, 0)
    robot.location = (-0.25, 0, 0)
    rover.location = (1.15, 0.1, 0)
    rover.rotation_euler = (0, 0, math.radians(-30))
    setup_render()
    camera((-0.6, -5.0, 1.6), (0.12, 0, 0.88), lens=50)
    render('crew_closeup', res=(1800, 1100))
    for o in (astro, robot):
        o.rotation_euler = (0, 0, math.radians(150))
    camera((-0.75, -4.0, 1.5), (-0.75, 0, 0.92), lens=60)
    render('crew_back', res=(1200, 1100))
    robot.rotation_euler = (0, 0, 0)
    camera((-0.45, -1.35, 1.72), (-0.25, 0, 1.52), lens=60)
    render('crew_robot', res=(1000, 1000))
    # Motion sheet: each clip caught at a telling moment.
    for o in (astro, robot, rover):
        o.location = (0, 0, -50)
    shots = [(astro, 'Idle', 0), (astro, 'Walk', 0.0), (astro, 'Walk', 0.3), (astro, 'Run', 0.02), (astro, 'Run', 0.2), (astro, 'Point', 1.0), (astro, 'Talk', 0.6), (astro, 'Kneel', 2.4), (astro, 'Weld', 1.0),
             (robot, 'Idle', 0), (robot, 'Walk', 0.0), (robot, 'Walk', 0.25), (robot, 'Walk', 0.55), (robot, 'Scan', 1.6), (robot, 'Work', 0.0), (robot, 'Work', 0.9), (robot, 'Work', 1.7)]
    for k, (src, act, t) in enumerate(shots):
        o = posed(src, act, t)
        o.location = ((k % 9 - 4) * 1.35, 2.6 if k < 9 else 0, 0)
        o.rotation_euler = (0, 0, math.radians(-52))
    camera((0, -11, 4.4), (0, 1.2, 0.9), lens=36)
    render('crew_motions', res=(2000, 1000))


if __name__ == '__main__':
    main()
