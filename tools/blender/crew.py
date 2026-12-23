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
scenes. The robot follows the robot portraits (assets/c009..c024): an armoured
helmet head with a dark face screen and a glowing kaomoji, a mechanical neck,
bolted plates over dark joints, lifting eyes on the shoulders.
"""

import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from common import *  # noqa: E402,F403
import rig  # noqa: E402

M = {}


def make_materials():
    M['suit'] = mat('Suit', srgb(0xe8e6e0), metal=0.0, rough=0.8)
    M['shell'] = mat('White', srgb(0xeceae5), metal=0.0, rough=0.45)
    M['suitDark'] = mat('SuitDark', srgb(0x4a4d53), metal=0.2, rough=0.6)
    M['joint'] = mat('Dark', srgb(0x2b2e33), metal=0.6, rough=0.45)
    M['steel'] = mat('Steel', srgb(0xa8adb2), metal=0.9, rough=0.35)
    M['stripe'] = mat('Stripe', srgb(0xe07020), metal=0.0, rough=0.5)
    M['paint'] = mat('RobotPaint', srgb(0xe2761f), metal=0.1, rough=0.45)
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
    start = len(PARTS)

    def side(sx):
        # Leg: lunar overshoe with a treaded sole, knee pad, cloth folds at the joints.
        x = sx * 0.115
        use_bone(f'Foot_{side_of(sx)}')
        slabby('Sole', (0.135, 0.31, 0.035), (x, -0.035, 0.0175), M['joint'], 0.010, seg=1)
        for k in range(6):
            link(box('Tread', (0.139, 0.018, 0.016), (x, -0.165 + k * 0.053, 0.008)), M['joint'])
        slabby('Boot', (0.128, 0.285, 0.085), (x, -0.035, 0.076), M['shell'], 0.028, top=(0.86, 0.66))
        use_bone(f'Shin_{side_of(sx)}')
        limb('Ankle', (x, 0.012, 0.09), (x, 0.012, 0.24), [(0.066, 0), (0.074, 0.25), (0.070, 0.6), (0.078, 0.9), (0.072, 1)], M['shell'])
        limb('BootCuff', (x, 0.012, 0.215), (x, 0.012, 0.245), [(0.078, 0), (0.084, 0.3), (0.084, 0.7), (0.078, 1)], M['suitDark'])
        limb('Shin', (x, 0.01, 0.235), (x, 0.0, 0.50), [(0.076, 0), (0.088, 0.12), (0.092, 0.45), (0.086, 0.62), (0.090, 0.72), (0.080, 0.82), (0.086, 0.9), (0.076, 1)], M['suit'])
        use_bone(f'Thigh_{side_of(sx)}')
        limb('Thigh', (x, 0.0, 0.485), (x * 0.95, 0.0, 0.90), [(0.076, 0), (0.090, 0.07), (0.082, 0.14), (0.096, 0.22), (0.104, 0.5), (0.108, 0.8), (0.100, 1)], M['suit'], 18)
        limb('LegStripe', (x, 0.0, 0.69), (x * 0.98, 0.0, 0.725), [(0.1055, 0), (0.1075, 0.5), (0.1055, 1)], M['stripe'], 18)
        use_bone(f'Shin_{side_of(sx)}')
        slabby('KneePad', (0.105, 0.035, 0.125), (x, -0.082, 0.495), M['suitDark'], 0.014, top=(0.8, 1), bottom=(0.8, 1))
        use_bone(f'Thigh_{side_of(sx)}')
        # Cloth over the hip and knee, so a bent leg has no gap.
        for q, r in (((x, 0, 0.495), 0.081), ((x * 0.96, 0, 0.90), 0.100)):
            link(sphere('LegBall', r, q, 14, 8), M['suit'], smooth_angle=60)
        slabby('ThighPocket', (0.030, 0.12, 0.14), (x + sx * 0.10, -0.005, 0.72 - 0.09), M['shell'], 0.010, seg=1)
        # Arm: pivoted bearing at the shoulder, bent elbow, wrist ring, gloved hand.
        sh, el, wr = Vector((sx * 0.262, 0.0, 1.385)), Vector((sx * 0.335, 0.012, 1.12)), Vector((sx * 0.335, -0.135, 0.91))
        use_bone(f'UpperArm_{side_of(sx)}')
        link(sphere('ShoulderBall', 0.098, sh, 18, 10), M['suit'], smooth_angle=60)
        use_bone('Chest')
        limb('ShoulderRing', sh + Vector((-sx * 0.055, 0, 0.018)), sh + Vector((-sx * 0.025, 0, 0.008)), [(0.098, 0), (0.106, 0.3), (0.106, 0.7), (0.098, 1)], M['steel'], 20)
        use_bone(f'UpperArm_{side_of(sx)}')
        limb('UpperArm', sh, el, [(0.092, 0), (0.086, 0.25), (0.082, 0.55), (0.076, 0.72), (0.082, 0.8), (0.074, 0.88), (0.080, 0.95), (0.070, 1)], M['suit'])
        limb('ArmStripe', sh.lerp(el, 0.36), sh.lerp(el, 0.48), [(0.0865, 0), (0.0885, 0.5), (0.0855, 1)], M['stripe'])
        link(sphere('Elbow', 0.076, el, 14, 8), M['suit'], smooth_angle=60)
        use_bone(f'Forearm_{side_of(sx)}')
        limb('Forearm', el, wr, [(0.074, 0), (0.080, 0.08), (0.072, 0.18), (0.078, 0.3), (0.070, 0.7), (0.060, 1)], M['suit'])
        d = (wr - el).normalized()
        limb('Wrist', wr - d * 0.02, wr + d * 0.022, [(0.062, 0), (0.069, 0.25), (0.069, 0.75), (0.060, 1)], M['blue'] if sx < 0 else M['red'])
        use_bone(f'Hand_{side_of(sx)}')
        limb('GloveCuff', wr + d * 0.015, wr + d * 0.06, [(0.058, 0), (0.054, 1)], M['suitDark'], 14)
        palm = wr + d * 0.095
        with placed(matrix=Matrix.Translation(palm) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()):
            slabby('Palm', (0.092, 0.050, 0.095), (0, 0, 0), M['suitDark'], 0.018)
            for f in range(4):
                fx = -0.034 + f * 0.0227
                limb('Finger', (fx, 0, 0.040), (fx, 0.012, 0.085), [(0.0125, 0), (0.0125, 1)], M['suitDark'], 7)
                limb('FingerTip', (fx, 0.012, 0.083), (fx, 0.036, 0.110), [(0.0122, 0), (0.0115, 0.7), (0.006, 1)], M['joint'], 7)
            limb('Thumb', (sx * -0.044, 0.004, -0.010), (sx * -0.066, 0.030, 0.045), [(0.0150, 0), (0.0145, 0.8), (0.007, 1)], M['suitDark'], 8)
    mirrored(side)
    use_bone('Forearm_L')
    # Checklist cuff on the left forearm.
    link(box('CuffPad', (0.075, 0.016, 0.105), (0.338, -0.135, 1.035), (0.62, 0, 0)), M['joint'], bevel=0.004)
    link(box('CuffScreen', (0.056, 0.004, 0.075), (0.338, -0.1425, 1.041), (0.62, 0, 0)), M['eye'])
    use_bone('Hips')
    # Hips and brief section with a waist bearing; hard upper torso.
    slabby('Hips', (0.355, 0.265, 0.17), (0, 0.0, 0.905), M['suit'], 0.05, bottom=(0.86, 0.9))
    limb('WaistRing', (0, 0, 0.975), (0, 0, 1.012), [(0.176, 0), (0.186, 0.25), (0.186, 0.75), (0.176, 1)], M['steel'], 28, 0.82)
    use_bone('Chest')
    slabby('Belly', (0.36, 0.265, 0.10), (0, 0, 1.03), M['suit'], 0.035)
    slabby('Torso', (0.43, 0.30, 0.36), (0, 0.0, 1.235), M['shell'], 0.065, bottom=(0.86, 0.9), top=(0.86, 0.86))
    for s in (-1, 1):
        link(box('Harness', (0.036, 0.012, 0.30), (s * 0.125, -0.150, 1.25), (0.03, 0, 0)), M['stripe'], bevel=0.004)
        link(box('Buckle', (0.050, 0.018, 0.030), (s * 0.125, -0.154, 1.33)), M['steel'], bevel=0.004)
        disc('WaistLug', 0.017, 0.03, (s * 0.17, -0.09, 0.955), (s, -0.5, 0), M['steel'], 10)
    # Chest control unit: display, switches, hose connectors.
    slabby('ChestUnit', (0.215, 0.075, 0.150), (0, -0.172, 1.155), M['suitDark'], 0.014, seg=1)
    link(box('ChestScreen', (0.085, 0.006, 0.045), (-0.045, -0.2105, 1.185)), M['eye'])
    for k in range(3):
        link(box('Switch', (0.016, 0.018, 0.022), (0.030 + k * 0.026, -0.212, 1.188)), (M['red'], M['shell'], M['yellow'])[k], bevel=0.002)
    for k in range(4):
        disc('Knob', 0.013, 0.018, (-0.072 + k * 0.046, -0.214, 1.118), (0, -1, 0), M['steel'], 10)
    for s in (-1, 1):
        disc('HosePort', 0.024, 0.03, (s * 0.092, -0.165, 1.065), (s * 0.3, -1, -0.2), M['blue'] if s < 0 else M['red'], 14, 0.003)
        sweep('Hose', [(s * 0.095, -0.180, 1.062), (s * 0.150, -0.215, 1.01), (s * 0.225, -0.100, 1.03), (s * 0.205, 0.10, 1.09), (s * 0.150, 0.18, 1.10)], 0.0145, M['suitDark'], 8, bend=0.07)
    # Neck ring, helmet bubble, gold visor with its hood, lamps and a camera.
    limb('NeckRing', (0, 0.0, 1.405), (0, -0.004, 1.455), [(0.150, 0), (0.158, 0.2), (0.158, 0.75), (0.146, 1)], M['steel'], 28)
    use_bone('Head')
    o = sphere('Helmet', 0.168, (0, 0.012, 1.600), 28, 16)
    o.scale = (0.96, 1.03, 1.08)
    link(o, M['shell'], smooth_angle=60)
    v = sphere('Visor', 0.150, (0, -0.036, 1.598), 28, 16)
    v.scale = (0.99, 0.98, 0.86)
    link(v, M['visor'], smooth_angle=60)
    # Rim round the visor opening.
    n = 28
    pts = []
    for k in range(n + 1):
        a = k / n * math.tau
        pts.append((0.146 * math.cos(a), -0.075 + 0.042 * abs(math.cos(a)) ** 2, 1.600 + 0.133 * math.sin(a)))
    sweep('VisorRim', pts, 0.0095, M['joint'], 6, bend=0.004)
    for s in (-1, 1):
        disc('EarPod', 0.044, 0.030, (s * 0.166, 0.018, 1.600), (s, 0, 0), M['stripe'], 20, 0.006)
        slabby('LampBox', (0.040, 0.060, 0.034), (s * 0.138, -0.055, 1.722), M['suitDark'], 0.008, seg=1)
        link(box('HelmetLamp', (0.030, 0.006, 0.024), (s * 0.138, -0.087, 1.722)), M['lamp'])
    slabby('HelmetCam', (0.036, 0.055, 0.030), (0, -0.035, 1.788), M['joint'], 0.006, seg=1)
    disc('CamEye', 0.009, 0.006, (0, -0.064, 1.788), (0, -1, 0), M['eye'], 10)
    link(box('HelmetStripe', (0.030, 0.17, 0.006), (0, 0.085, 1.765), (0.42, 0, 0)), M['stripe'], bevel=0.002)
    use_bone('Chest')
    # Life-support pack: hard case, oxygen bottles, sublimator louvres, antenna, tether reel.
    slabby('Backpack', (0.40, 0.185, 0.57), (0, 0.262, 1.235), M['shell'], 0.035, top=(0.88, 0.8))
    slabby('PackHood', (0.33, 0.13, 0.10), (0, 0.255, 1.545), M['suitDark'], 0.022, top=(0.85, 0.75))
    link(box('PackPanel', (0.28, 0.014, 0.30), (0, 0.356, 1.27)), M['body'], bevel=0.004)
    for k in range(6):
        link(box('PackVane', (0.22, 0.012, 0.013), (0, 0.365, 1.17 + k * 0.026), (0.5, 0, 0)), M['joint'])
    link(box('PackLabel', (0.10, 0.004, 0.040), (-0.07, 0.365, 1.375)), M['stripe'])
    lampx = 0.10
    link(box('PackLight', (0.030, 0.010, 0.018), (lampx, 0.366, 1.378)), M['beacon'])
    for s in (-1, 1):
        limb('Bottle', (s * 0.085, 0.300, 0.90), (s * 0.085, 0.300, 0.985), [(0.030, 0), (0.050, 0.3), (0.054, 0.7), (0.054, 1)], M['blue'] if s < 0 else M['steel'], 14)
        link(box('PackRail', (0.014, 0.022, 0.44), (s * 0.198, 0.275, 1.24)), M['suitDark'], bevel=0.004)
    limb('Antenna', (0.135, 0.28, 1.55), (0.135, 0.29, 1.86), [(0.007, 0), (0.0045, 0.1), (0.003, 1)], M['joint'], 6)
    link(sphere('AntennaTip', 0.009, (0.135, 0.29, 1.862), 8, 5), M['beacon'])
    disc('Reel', 0.045, 0.030, (-0.19, 0.03, 0.945), (-1, 0, 0), M['steel'], 16, 0.004)
    use_bone()
    return join(PARTS[start:], 'Astronaut', rig.BONES)


def build_robot():
    start = len(PARTS)
    P, J, S = M['paint'], M['joint'], M['steel']

    def bolt(p, out, r=0.0085):
        disc('Bolt', r, 0.007, p, out, S, 6)

    def eyebolt(p, rz=0.0):
        with placed(p, rz):
            for u in (-1, 1):
                limb('EyeLeg', (u * 0.016, 0, 0), (u * 0.016, 0, 0.024), [(0.0055, 0), (0.0055, 1)], S, 6)
            limb('EyeTop', (-0.0195, 0, 0.026), (0.0195, 0, 0.026), [(0.0055, 0), (0.0055, 1)], S, 6)

    def side(sx):
        # Foot: split toe, heel, ankle fork with two little actuators.
        x = sx * 0.125
        use_bone(f'Foot_{side_of(sx)}')
        slabby('Toe', (0.135, 0.150, 0.060), (x, -0.120, 0.036), P, 0.014, top=(0.86, 0.62), seg=1)
        slabby('ToeSole', (0.140, 0.155, 0.016), (x, -0.120, 0.008), J, 0.004, seg=1)
        slabby('Heel', (0.120, 0.125, 0.070), (x, 0.030, 0.043), J, 0.014, top=(0.8, 0.75), seg=1)
        link(box('HeelSole', (0.126, 0.135, 0.014), (x, 0.030, 0.007)), J, bevel=0.003)
        disc('Ankle', 0.040, 0.105, (x, 0.0, 0.115), (1, 0, 0), S, 16, 0.006)
        # Shin: dark core inside an armoured shell, calf piston behind.
        use_bone(f'Shin_{side_of(sx)}')
        limb('ShinCore', (x, 0, 0.11), (x, 0, 0.47), [(0.036, 0), (0.040, 0.5), (0.044, 1)], J, 12)
        slabby('ShinPlate', (0.140, 0.125, 0.270), (x, -0.012, 0.302), P, 0.022, bottom=(0.72, 0.74), top=(1.0, 1.0))
        link(box('ShinInset', (0.060, 0.012, 0.150), (x, -0.074, 0.315), (0.06, 0, 0)), J, bevel=0.004)
        link(box('ShinStripe', (0.142, 0.110, 0.020), (x, -0.012, 0.405)), M['shell'], bevel=0.003)
        for u in (-1, 1):
            limb('Calf', (x + u * 0.032, 0.062, 0.135), (x + u * 0.032, 0.070, 0.300), [(0.008, 0), (0.008, 1)], S, 8)
            limb('CalfCyl', (x + u * 0.032, 0.066, 0.225), (x + u * 0.032, 0.070, 0.400), [(0.014, 0), (0.014, 1)], J, 10)
        # Knee: big drum with a guard.
        disc('Knee', 0.056, 0.140, (x, 0.0, 0.485), (1, 0, 0), J, 20, 0.006)
        disc('KneeCap', 0.038, 0.152, (x, 0.0, 0.485), (1, 0, 0), S, 16, 0.005)
        slabby('KneeGuard', (0.105, 0.050, 0.120), (x, -0.066, 0.500), P, 0.016, top=(0.78, 0.8), bottom=(0.7, 0.8), seg=1)
        bolt((x, -0.092, 0.500), (0, -1, 0))
        # Thigh.
        use_bone(f'Thigh_{side_of(sx)}')
        limb('ThighCore', (x, 0, 0.49), (x * 0.94, 0, 0.87), [(0.044, 0), (0.050, 0.5), (0.054, 1)], J, 12)
        slabby('ThighPlate', (0.158, 0.162, 0.245), (x + sx * 0.004, -0.004, 0.690), P, 0.028, bottom=(0.80, 0.78))
        link(box('ThighVent', (0.010, 0.075, 0.075), (x + sx * 0.082, 0.0, 0.700)), J, bevel=0.002)
        for k in range(3):
            link(box('ThighSlat', (0.014, 0.072, 0.010), (x + sx * 0.083, 0.0, 0.678 + k * 0.022), (0, 0, 0)), S)
        for z in (0.625, 0.765):
            bolt((x + 0.045, -0.083 if z > 0.7 else -0.076, z), (0, -1, 0))
            bolt((x - 0.045, -0.083 if z > 0.7 else -0.076, z), (0, -1, 0))
        disc('HipJoint', 0.062, 0.080, (sx * 0.150, 0.0, 0.885), (1, 0, 0), J, 20, 0.008)
        disc('HipCap', 0.040, 0.096, (sx * 0.152, 0.0, 0.885), (1, 0, 0), S, 14, 0.005)

        # Arm: shoulder ball under a stepped pauldron, elbow drum, boxy forearm, three-finger-and-thumb hand.
        sh, el, wr = Vector((sx * 0.268, 0.0, 1.372)), Vector((sx * 0.322, 0.014, 1.100)), Vector((sx * 0.322, -0.115, 0.880))
        use_bone(f'UpperArm_{side_of(sx)}')
        link(sphere('ShoulderBall', 0.076, sh, 16, 10), J, smooth_angle=60)
        with placed(matrix=Matrix.Translation(sh + Vector((sx * 0.026, 0, 0.018))) @ Matrix.Rotation(sx * 0.22, 4, 'Y')):
            slabby('Pauldron', (0.165, 0.215, 0.140), (0, 0, 0.012), P, 0.036, top=(0.72, 0.78))
            slabby('PauldronLip', (0.176, 0.226, 0.030), (0, 0, -0.050), P, 0.010, seg=1)
            link(box('PauldronStripe', (0.150, 0.040, 0.126), (sx * 0.0135, 0.0, 0.0175)), M['shell'], bevel=0.030)
            bolt((sx * 0.086, 0.068, -0.030), (sx, 0, 0.1))
            bolt((sx * 0.086, -0.068, -0.030), (sx, 0, 0.1))
        eyebolt(sh + Vector((sx * 0.008, 0.0, 0.094)))
        limb('UpperArmCore', sh, el, [(0.050, 0), (0.044, 1)], J, 12)
        slab_m = Matrix.Translation(sh.lerp(el, 0.60)) @ (sh - el).normalized().to_track_quat('Z', 'Y').to_matrix().to_4x4()
        with placed(matrix=slab_m):
            limb('ArmSleeve', (0, 0, -0.058), (0, 0, 0.062), [(0.054, 0), (0.062, 0.12), (0.064, 0.88), (0.056, 1)], P, 8)
        disc('Elbow', 0.050, 0.118, el, (1, 0, 0), J, 18, 0.006)
        disc('ElbowCap', 0.032, 0.130, el, (1, 0, 0), S, 14, 0.004)
        use_bone(f'Forearm_{side_of(sx)}')
        fd = (wr - el).normalized()
        with placed(matrix=Matrix.Translation(el.lerp(wr, 0.52)) @ (-fd).to_track_quat('Z', 'Y').to_matrix().to_4x4()):
            slabby('Forearm', (0.118, 0.122, 0.190), (0, 0, 0), P, 0.024, bottom=(0.76, 0.76))
            link(box('ForearmInset', (0.122, 0.050, 0.110), (0, 0, 0.012)), J, bevel=0.004)
            link(box('ForearmBand', (0.112, 0.116, 0.016), (0, 0, -0.058)), M['shell'], bevel=0.004)
            for u in (-1, 1):
                limb('ArmPiston', (u * 0.036, -0.058, 0.105), (u * 0.036, -0.052, -0.090), [(0.008, 0), (0.008, 1)], S, 7)
        limb('Wrist', wr - fd * 0.015, wr + fd * 0.035, [(0.036, 0), (0.042, 0.3), (0.042, 0.7), (0.034, 1)], S, 14)
        use_bone(f'Hand_{side_of(sx)}')
        with placed(matrix=Matrix.Translation(wr + fd * 0.075) @ fd.to_track_quat('Z', 'Y').to_matrix().to_4x4()):
            slabby('Palm', (0.090, 0.046, 0.085), (0, 0, 0), J, 0.010, seg=1)
            slabby('HandPlate', (0.080, 0.016, 0.070), (0, -0.026, 0.002), P, 0.005, seg=1)
            for f in range(3):
                fx = -0.030 + f * 0.030
                disc('Knuckle', 0.0125, 0.024, (fx, 0.0, 0.046), (1, 0, 0), S, 10)
                link(box('Finger1', (0.021, 0.022, 0.046), (fx, 0.004, 0.070), (-0.12, 0, 0)), J, bevel=0.004)
                link(box('Finger2', (0.019, 0.020, 0.040), (fx, 0.020, 0.105), (-0.65, 0, 0)), J, bevel=0.004)
            link(box('Thumb1', (0.022, 0.024, 0.048), (-sx * 0.052, 0.014, 0.010), (-0.35, sx * -0.5, 0)), J, bevel=0.004)
            link(box('Thumb2', (0.019, 0.021, 0.036), (-sx * 0.066, 0.034, 0.045), (-0.55, 0, 0)), J, bevel=0.004)
    mirrored(side)

    # Pelvis, flexible waist, chest and back unit.
    use_bone('Hips')
    slabby('Pelvis', (0.235, 0.180, 0.125), (0, 0.0, 0.885), P, 0.026, bottom=(0.55, 0.75))
    slabby('PelvisGuard', (0.105, 0.040, 0.130), (0, -0.094, 0.880), M['shell'], 0.012, bottom=(0.55, 0.8), seg=1)
    for k in range(4):
        limb('Waist', (0, 0.004, 0.945 + k * 0.027), (0, 0.004, 0.970 + k * 0.027), [(0.092, 0), (0.104, 0.3), (0.104, 0.7), (0.092, 1)], J, 20, 0.82)
    use_bone('Chest')
    for u in (-1, 1):
        limb('WaistRam', (u * 0.105, -0.045, 0.930), (u * 0.125, -0.062, 1.085), [(0.011, 0), (0.011, 0.5), (0.016, 0.52), (0.016, 1)], S, 9)
    slabby('Abdomen', (0.300, 0.215, 0.085), (0, 0, 1.075), J, 0.020)
    slabby('Chest', (0.430, 0.265, 0.280), (0, 0.0, 1.250), P, 0.050, bottom=(0.74, 0.86), top=(0.90, 0.84))
    for u in (-1, 1):
        slabby('ChestPlate', (0.170, 0.050, 0.150), (u * 0.098, -0.122, 1.285), P, 0.016, (0.10, 0, 0), top=(0.92, 0.7), bottom=(0.86, 0.9), seg=1)
        link(box('ChestStripe', (0.120, 0.006, 0.020), (u * 0.098, -0.149, 1.318), (0.10, 0, 0)), M['shell'])
        for dz in (-0.052, 0.052):
            bolt((u * 0.158, -0.150 - dz * 0.05, 1.285 + dz), (0, -1, 0), 0.0075)
        slabby('Clamp', (0.052, 0.050, 0.060), (u * 0.150, -0.110, 1.395), J, 0.008, seg=1)
        link(box('ClampBar', (0.040, 0.060, 0.012), (u * 0.150, -0.110, 1.402)), S, bevel=0.003)
        # Side ribs with cooling slots.
        for k in range(4):
            link(box('RibSlot', (0.012, 0.120, 0.011), (u * 0.176, 0.0, 1.170 + k * 0.026), (0, u * 0.18, 0)), J)
    slabby('ChestCore', (0.110, 0.030, 0.085), (0, -0.128, 1.155), J, 0.008, seg=1)
    disc('CoreRing', 0.030, 0.014, (0, -0.146, 1.155), (0, -1, 0), S, 18, 0.003)
    disc('CoreLight', 0.021, 0.018, (0, -0.146, 1.155), (0, -1, 0), M['face'], 16)
    slabby('Collar', (0.250, 0.200, 0.055), (0, -0.008, 1.398), P, 0.016, top=(0.78, 0.82))
    for u in (-1, 1):
        disc('ShoulderLink', 0.046, 0.110, (u * 0.205, 0.0, 1.355), (1, 0, 0), J, 16, 0.006)
    # Power pack: battery bricks, radiator fins, lifting handle, aerial.
    slabby('Pack', (0.320, 0.140, 0.340), (0, 0.185, 1.235), J, 0.022, top=(0.9, 0.85))
    for u in (-1, 1):
        slabby('Battery', (0.125, 0.060, 0.230), (u * 0.075, 0.250, 1.220), P, 0.012, seg=1)
        link(box('BatteryTag', (0.060, 0.006, 0.030), (u * 0.075, 0.281, 1.300)), M['yellow'])
        link(box('BatteryLed', (0.030, 0.006, 0.008), (u * 0.075, 0.282, 1.145)), M['eye'])
        sweep('PackHose', [(u * 0.110, 0.170, 1.085), (u * 0.150, 0.160, 1.020), (u * 0.120, 0.070, 1.000)], 0.012, J, 8, bend=0.04)
    for k in range(7):
        link(box('Fin', (0.240, 0.060, 0.007), (0, 0.215, 1.372 + k * 0.012)), S)
    limb('Handle', (-0.075, 0.245, 1.478), (0.075, 0.245, 1.478), [(0.009, 0), (0.009, 1)], S, 8)
    for u in (-1, 1):
        limb('HandleLeg', (u * 0.075, 0.235, 1.430), (u * 0.075, 0.245, 1.480), [(0.008, 0), (0.008, 1)], S, 8)
    limb('Aerial', (-0.130, 0.200, 1.390), (-0.140, 0.215, 1.840), [(0.009, 0), (0.005, 0.12), (0.003, 1)], J, 6)
    link(sphere('AerialTip', 0.010, (-0.140, 0.215, 1.842), 8, 5), M['beacon'])

    # Neck: ribbed column with four little rams.
    for k in range(4):
        limb('Neck', (0, 0.008, 1.412 + k * 0.022), (0, 0.008, 1.432 + k * 0.022), [(0.050, 0), (0.058, 0.3), (0.058, 0.7), (0.050, 1)], J, 16)
    for u in (-1, 1):
        for y in (-0.050, 0.055):
            limb('NeckRam', (u * 0.075, y, 1.415), (u * 0.058, y * 0.9, 1.525), [(0.0095, 0), (0.0095, 0.5), (0.006, 0.52), (0.006, 1)], S, 8)

    use_bone('Head')
    # Head: faceted helmet of armour plates round a recessed face screen.
    z0 = 1.650
    slabby('Skull', (0.268, 0.270, 0.270), (0, 0.020, z0), P, 0.055, top=(0.80, 0.78), bottom=(0.80, 0.80), seg=2)
    slabby('Crest', (0.110, 0.225, 0.032), (0, 0.018, z0 + 0.136), P, 0.012, top=(0.72, 0.80), seg=1)
    slabby('Brow', (0.236, 0.060, 0.062), (0, -0.112, z0 + 0.082), P, 0.014, (-0.22, 0, 0), top=(0.84, 0.8), seg=1)
    link(box('BrowVent', (0.072, 0.012, 0.014), (0, -0.147, z0 + 0.094), (-0.22, 0, 0)), J)
    slabby('Jaw', (0.196, 0.075, 0.062), (0, -0.106, z0 - 0.102), P, 0.014, (0.28, 0, 0), bottom=(0.62, 0.8), seg=1)
    for k in range(5):
        link(box('JawHazard', (0.018, 0.008, 0.040), (-0.058 + k * 0.029, -0.1445, z0 - 0.097), (0.28, 0.5, 0)), M['yellow'] if k % 2 == 0 else J)
    slabby('Chin', (0.070, 0.050, 0.034), (0, -0.104, z0 - 0.140), J, 0.008, bottom=(0.7, 0.8), seg=1)
    for u in (-1, 1):
        slabby('Cheek', (0.034, 0.090, 0.150), (u * 0.118, -0.098, z0 - 0.010), P, 0.012, (0, 0, u * -0.28), top=(1, 0.8), bottom=(0.9, 0.7), seg=1)
        disc('Ear', 0.056, 0.040, (u * 0.138, 0.020, z0 - 0.004), (u, 0, 0), P, 8, 0.008)
        disc('EarHub', 0.030, 0.056, (u * 0.138, 0.020, z0 - 0.004), (u, 0, 0), J, 14, 0.004)
        for k in range(3):
            link(box('TempleSlot', (0.010, 0.050, 0.007), (u * 0.128, 0.095, z0 - 0.018 + k * 0.016)), J)
        for z in (-0.072, 0.058):
            bolt((u * 0.121, -0.139, z0 + z), (u * 0.3, -1, 0), 0.0065)
        eyebolt((u * 0.088, 0.030, z0 + 0.128), 1.57)
    # Screen: dark glass in a bevelled bezel, the smiling face drawn in light.
    link(box('Bezel', (0.206, 0.030, 0.150), (0, -0.128, z0 - 0.008)), J, bevel=0.018, segments=2)
    link(box('Screen', (0.178, 0.030, 0.124), (0, -0.1315, z0 - 0.008)), M['screen'], bevel=0.016, segments=2)
    y = -0.1485

    def line(pts, r=0.0042):
        sweep('Face', [(px, y, z0 - 0.008 + pz) for px, pz in pts], r, M['face'], 5, bend=0.006)
    for u in (-1, 1):
        line([(u * 0.040 + 0.0175 * math.cos(a), 0.008 + 0.0190 * math.sin(a)) for a in (3.05, 2.4, 1.85, 1.29, 0.74, 0.09)])
        line([(u * 0.066, 0.034), (u * 0.0745, 0.016), (u * 0.0765, 0.0), (u * 0.0745, -0.016), (u * 0.066, -0.034)], 0.0036)
    line([(0.021 * math.cos(a), -0.020 + 0.014 * math.sin(a)) for a in (3.3, 3.9, 4.45, 4.98, 5.52, 6.12)])
    # Work lamps on the temples.
    for u in (-1, 1):
        slabby('LampBox', (0.040, 0.050, 0.036), (u * 0.108, -0.062, z0 + 0.128), J, 0.007, seg=1)
        link(box('HeadLamp', (0.030, 0.006, 0.026), (u * 0.108, -0.089, z0 + 0.128)), M['lamp'])
    use_bone()
    return join(PARTS[start:], 'Robot', rig.BONES)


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


ASTRONAUT = rig.skeleton((0, 0, 0.92), (0, 0, 1.00), (0, 0.005, 1.43), (0.262, 0, 1.385), (0.335, 0.012, 1.12), (0.335, -0.135, 0.91),
                         (0.111, 0, 0.90), (0.115, 0, 0.495), (0.115, 0.010, 0.115))
ROBOT = rig.skeleton((0, 0, 0.885), (0, 0.004, 0.95), (0, 0.008, 1.505), (0.268, 0, 1.372), (0.322, 0.014, 1.10), (0.322, -0.115, 0.88),
                     (0.125, 0, 0.885), (0.125, 0, 0.485), (0.125, 0, 0.115))
RIGS = {'Astronaut': (ASTRONAUT, rig.ASTRONAUT), 'Robot': (ROBOT, rig.ROBOT)}


def posed(src, action, t):
    """A copy of a figure frozen in a motion, for the previews."""
    rest, motions = RIGS[src.name.split('.')[0]]
    mats = rig.matrices(rest, rig.solve(rest, motions[action][1](t)))
    o = src.copy()
    o.data = src.data.copy()
    own = [0] * len(o.data.vertices)
    o.data.attributes['bone'].data.foreach_get('value', own)
    for v, b in zip(o.data.vertices, own):
        v.co = mats[rig.BONES[b]] @ v.co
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
