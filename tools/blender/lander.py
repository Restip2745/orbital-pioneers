"""
Orbital Dawn: methalox crew/cargo lander, built from code.

Run headless (from the repo root):

    "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --factory-startup --python tools/blender/lander.py

Optional args after `--`:
    --no-render     export the .glb only
    --samples N     Cycles samples for the previews (default 96)

Outputs:
    src/models/lander.glb.gz       the game model (glTF binary)
    docs/models/lander_*.png       preview renders

Model contract (same as buildLander() in src/render/models.ts):
    base (footpads) at y = 0, up along +Y, height ~= 1 unit, front window faces +Z.
Blender is Z-up / -Y-forward; the glTF exporter converts to three.js Y-up,
so in this file "front" is -Y and "up" is +Z.
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from common import *  # noqa: E402,F403  (bpy, Vector, Matrix, mesh helpers, render helpers)
import kit  # noqa: E402
from kit import dish_antenna, window  # noqa: E402

# ── Materials (kept few and PBR-plain so they map 1:1 onto MeshStandardMaterial) ──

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
    M['steel'] = mat('Steel', srgb(0xa8adb2), metal=0.9, rough=0.35)
    M['radiator'] = mat('Radiator', srgb(0xe9e6de), metal=0.05, rough=0.7)
    M['white'] = mat('White', srgb(0xe8e4da), metal=0.0, rough=0.6)
    M['blue'] = mat('PumpBlue', srgb(0x2b5f8f), metal=0.2, rough=0.5)
    M['yellow'] = mat('Yellow', srgb(0xd9a21c), metal=0.1, rough=0.5)
    M['pipe'] = mat('Pipe', srgb(0xb7a27a), metal=0.8, rough=0.4)
    kit.M.update(grey=M['hull'], white=M['white'], dark=M['hullDark'], seam=M['seam'], truss=M['steel'], steel=M['steel'],
                 decal=M['decal'], yellow=M['yellow'], foil=M['foil'], warm=M['warm'], cool=M['window'], red=M['red'])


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


def panel(k, t, w, h, d, m, z0, z1, off=0.0, bevel=0.003):
    """Plate lying on side k of the octagonal hull: t across, centred between heights z0 and z1."""
    a = k / OCT * math.tau
    p0, p1 = apothem(cabin_r(z0)), apothem(cabin_r(z1))
    n = Vector((z1 - z0, 0, p0 - p1)).normalized()
    c = Vector(((p0 + p1) / 2, 0, (z0 + z1) / 2)) + n * (d / 2 + off)
    f = Matrix.Rotation(a, 4, 'Z') @ Matrix.Translation(c) @ Matrix.Rotation(-math.atan2(p0 - p1, z1 - z0), 4, 'Y')
    o = box('Panel', (d, w, h), (0, 0, 0))
    o.matrix_basis = f @ Matrix.Translation((0, t, 0))
    return link(o, m, bevel=bevel)


def build_lander():
    # Aeroshell / thrust plate: wide, shallow, charred ablator tiles on the underside.
    link(lathe('Aeroshell', [(0.12, 0.270), (0.26, 0.279), (0.40, 0.290), (0.43, 0.315), (0.40, 0.335), (0.0, 0.335)], 48), M['shield'], bevel=0.004)
    link(lathe('ShellRim', [(0.430, 0.309), (0.436, 0.311), (0.436, 0.319), (0.430, 0.321)], 48, cap_top=False, cap_bottom=False), M['steel'])
    for i in range(24):
        a = (i + 0.5) / 24 * math.tau
        o = box('ShellTile', (0.115, 0.082, 0.006), (0.345 * math.cos(a), 0.345 * math.sin(a), 0.2845), (0, -0.085, a))
        link(o, M['shield'], bevel=0.002)
    # Engine ports, gimballed bells with cooling hoops and turbopumps.
    for i in range(3):
        a = i / 3 * math.tau + math.pi / 2
        x, y = 0.13 * math.cos(a), 0.13 * math.sin(a)
        with placed((x, y, 0)):
            link(cyl(f'Port{i}', 0.056, 0.012, 28, loc=(0, 0, 0.268)), M['seam'])
            link(lathe('PortRing', [(0.056, 0.262), (0.063, 0.262), (0.063, 0.274), (0.056, 0.274)], 28, cap_top=False, cap_bottom=False), M['steel'])
            prof = [(0.068, 0.105), (0.065, 0.126), (0.060, 0.150), (0.053, 0.180), (0.044, 0.212), (0.030, 0.245), (0.034, 0.268)]
            link(lathe(f'Bell{i}', prof + [(r - 0.004, z) for r, z in reversed(prof)], 32, cap_top=False, cap_bottom=False), M['engine'], smooth_angle=50)
            for r, z in prof[1:5]:
                link(lathe('BellHoop', [(r, z - 0.002), (r + 0.0035, z), (r, z + 0.003)], 32, cap_top=False, cap_bottom=False), M['steel'])
            link(lathe(f'BellLip{i}', [(0.066, 0.102), (0.0715, 0.102), (0.0715, 0.110), (0.066, 0.110)], 32, cap_top=False, cap_bottom=False), M['hullDark'])
            link(cyl('Throat', 0.028, 0.003, 18, loc=(0, 0, 0.238)), M['seam'])
            for k in range(2):
                b = a + 1.3 + k * 3.4
                link(strut('Gimbal', (0.062 * math.cos(b), 0.062 * math.sin(b), 0.262), (0.047 * math.cos(b), 0.047 * math.sin(b), 0.212), 0.005, 8), M['steel'])
            sweep('Manifold', [(0.054 * math.cos(b), 0.054 * math.sin(b), 0.186) for b in [a + 0.5 + 0.35 * j for j in range(9)]], 0.0048, M['pipe'], 6)

    # Propulsion bay: octagonal frustum in gold blankets, tanks bulging behind the corner posts.
    link(lathe('PropBay', [(0.352, 0.335), (0.352, 0.44), (0.0, 0.44)], OCT, phase=OCT_PHASE), M['foil'], bevel=0.004)
    link(lathe('PropBayUpper', [(0.36, 0.44), (0.33, 0.60), (0.0, 0.60)], OCT, cap_bottom=False, phase=OCT_PHASE), M['hull'], bevel=0.004)
    for k in range(OCT):
        a = k / OCT * math.tau
        # Blanket seams, tie-downs and a black equipment door on every other lower face.
        for t in (-0.085, 0.0, 0.085):
            panel(k, t, 0.005, 0.090, 0.004, M['pipe'], 0.345, 0.434, off=-0.006, bevel=0)
        if k % 2 == 1:
            panel(k, 0.0, 0.105, 0.062, 0.012, M['hullDark'], 0.352, 0.426, off=-0.006)
            for t in (-0.038, 0.038):
                panel(k, t, 0.012, 0.014, 0.018, M['steel'], 0.352, 0.426, off=-0.006, bevel=0.001)
        # Corner posts.
        b = a + math.pi / OCT
        link(strut('Corner', (0.357 * math.cos(b), 0.357 * math.sin(b), 0.336), (0.360 * math.cos(b), 0.360 * math.sin(b), 0.440), 0.0085, 8), M['hullDark'])
        link(strut('CornerU', (0.360 * math.cos(b), 0.360 * math.sin(b), 0.446), (0.331 * math.cos(b), 0.331 * math.sin(b), 0.594), 0.0065, 8), M['steel'])
    for z, r in ((0.440, 0.364), (0.600, 0.334)):
        link(lathe(f'Band{z}', [(r - 0.02, z - 0.008), (r, z - 0.006), (r, z + 0.006), (r - 0.02, z + 0.008)], OCT, cap_bottom=False, cap_top=False, phase=OCT_PHASE), M['seam'])
    # Upper-bay faces: radiators to the sides, armour panels, service hatches, helium bottles behind.
    for k in range(OCT):
        if k in (0, 4):
            panel(k, 0, 0.215, 0.128, 0.007, M['hullDark'], 0.452, 0.590)
            for j in range(3):
                panel(k, -0.068 + 0.068 * j, 0.064, 0.116, 0.010, M['radiator'], 0.452, 0.590, off=0.002, bevel=0.0015)
            for j in range(5):
                panel(k, 0, 0.205, 0.0035, 0.004, M['pipe'], 0.452 + 0.024 * j, 0.492 + 0.024 * j, off=0.011, bevel=0)
        elif k in (6, 2):
            for t in (-0.062, 0.062):
                panel(k, t, 0.112, 0.124, 0.006, M['white'], 0.452, 0.590)
                panel(k, t, 0.060, 0.044, 0.010, M['hull'], 0.500, 0.572)
                panel(k, t * 1.55, 0.008, 0.012, 0.014, M['decal'], 0.500, 0.572, bevel=0.001)
        else:
            panel(k, 0, 0.226, 0.058, 0.006, M['white'], 0.524, 0.590)
            panel(k, 0.052, 0.110, 0.056, 0.006, M['hull'], 0.452, 0.516)
            panel(k, -0.060, 0.090, 0.056, 0.012, M['foil'], 0.452, 0.516)
            panel(k, 0.0, 0.10, 0.008, 0.010, M['yellow'], 0.545, 0.571, bevel=0.001)
    for s in (-1, 1):
        for y in (0.055, 0.105):
            o = lathe('Bottle', [(0.004, -0.055), (0.018, -0.050), (0.026, -0.036), (0.026, 0.036), (0.018, 0.050), (0.004, 0.055)], 16)
            o.location = (s * 0.115 + (0.030 if y > 0.1 else -0.030) * s, 0.352, 0.390)
            link(o, M['steel'] if y > 0.1 else M['white'], smooth_angle=50)

    # Crew/cargo cabin: tapered octagon in armour panels, dark cockpit band at the front.
    link(lathe('Cabin', [(0.33, 0.60), (0.29, 0.74), (0.20, 0.86), (0.0, 0.86)], OCT, cap_bottom=False, phase=OCT_PHASE), M['hull'], bevel=0.005)
    for k in range(OCT):
        front, hatch = k == 6, k == 0
        if not front and not hatch:
            panel(k, -0.054, 0.098, 0.084, 0.0055, M['white'], 0.648, 0.736)
            panel(k, 0.054, 0.098, 0.084, 0.0055, M['white'], 0.648, 0.736)
        panel(k, 0, 0.150 if k != 2 else 0.12, 0.080, 0.0055, M['white'] if k % 2 else M['hull'], 0.752, 0.836)
        if k in (5, 7, 1, 3):
            panel(k, 0.0, 0.052, 0.034, 0.010, M['hullDark'], 0.676, 0.718, off=0.002)
            panel(k, 0.0, 0.040, 0.023, 0.012, M['window'] if k > 3 else M['warm'], 0.682, 0.712, off=0.002, bevel=0.001)
        b = k / OCT * math.tau + math.pi / OCT
        link(strut('CabinPost', (0.329 * math.cos(b), 0.329 * math.sin(b), 0.606), (0.290 * math.cos(b), 0.290 * math.sin(b), 0.738), 0.006, 8), M['steel'])
        link(strut('CabinPostU', (0.290 * math.cos(b), 0.290 * math.sin(b), 0.742), (0.202 * math.cos(b), 0.202 * math.sin(b), 0.858), 0.005, 8), M['steel'])
    link(lathe('CabinBand', [(0.284, 0.734), (0.294, 0.736), (0.293, 0.744), (0.282, 0.746)], OCT, cap_bottom=False, cap_top=False, phase=OCT_PHASE), M['hullDark'])
    # Cockpit: three framed panes under a sun visor, landing windows below them.
    panel(6, 0, 0.226, 0.074, 0.010, M['seam'], 0.656, 0.730)
    for wx in (-0.072, 0.0, 0.072):
        panel(6, wx, 0.060, 0.050, 0.013, M['window'], 0.664, 0.724, bevel=0.004)
    for wx in (-0.108, -0.036, 0.036, 0.108):
        panel(6, wx, 0.007, 0.070, 0.017, M['steel'], 0.656, 0.730, bevel=0.0015)
    panel(6, 0, 0.236, 0.008, 0.040, M['hullDark'], 0.728, 0.740, bevel=0.002)
    for wx in (-0.055, 0.055):
        panel(6, wx, 0.050, 0.022, 0.009, M['window'], 0.625, 0.650, bevel=0.002)
    # Side hatch (+X face): frame, leaf with a wheel, porch light, grab rails.
    panel(0, 0, 0.128, 0.122, 0.010, M['hullDark'], 0.612, 0.736)
    panel(0, 0, 0.100, 0.102, 0.016, M['decal'], 0.618, 0.728, bevel=0.005)
    panel(0, 0, 0.036, 0.024, 0.019, M['window'], 0.690, 0.716, bevel=0.002)
    with placed(matrix=facing((apothem(cabin_r(0.655)) + 0.018, 0, 0.655), (1, 0, 0.28))):
        link(lathe('Wheel', [(0.017, -0.002), (0.020, 0), (0.017, 0.002)], 16, cap_top=False, cap_bottom=False), M['steel']).rotation_euler = (math.pi / 2, 0, 0)
        for k in range(3):
            a = k / 3 * math.tau
            link(strut('WheelArm', (0, 0, 0), (0.018 * math.cos(a), 0, 0.018 * math.sin(a)), 0.0018, 5), M['steel'])
    panel(0, 0, 0.034, 0.010, 0.016, M['warm'], 0.750, 0.762, bevel=0.001)
    for y in (-0.075, 0.075):
        x0, x1 = apothem(cabin_r(0.62)) + 0.018, apothem(cabin_r(0.72)) + 0.018
        link(strut('Grab', (x0, y, 0.622), (x1, y, 0.722), 0.0032, 6), M['yellow'])
        for z, x in ((0.622, x0), (0.722, x1)):
            link(strut('GrabFoot', (x, y, z), (x - 0.018, y, z), 0.0032, 6), M['yellow'])
    # Egress porch and ladder down to the ground on that side.
    link(box('Porch', (0.105, 0.135, 0.007), (0.362, 0, 0.603)), M['hullDark'], bevel=0.002)
    for y in (-0.064, 0.064):
        link(strut('PorchPost', (0.411, y, 0.606), (0.411, y, 0.662), 0.0028, 6), M['yellow'])
        link(strut('PorchRail', (0.315, y, 0.662), (0.411, y, 0.662), 0.0028, 6), M['yellow'])
        link(strut('PorchStay', (0.406, y, 0.600), (0.345, y, 0.520), 0.0045, 6), M['steel'])
    top, bot = Vector((0.414, 0, 0.600)), Vector((0.535, 0, 0.030))
    for y in (-0.034, 0.034):
        link(strut(f'LadderRail{y}', (top.x, y, top.z), (bot.x, y, bot.z), 0.0038, 6), M['steel'])
    for k in range(15):
        p = top.lerp(bot, (k + 0.6) / 15)
        link(strut(f'Rung{k}', (p.x, -0.034, p.z), (p.x, 0.034, p.z), 0.0028, 5), M['yellow'])
    # ID stripe around the cabin.
    link(lathe('IDStripe', [(0.3275, 0.618), (0.3235, 0.632)], OCT, cap_bottom=False, cap_top=False, phase=OCT_PHASE), M['decal'])

    # RCS quads at four corners of the cabin base, on outriggers with their feed lines.
    for i in range(4):
        a = i / 4 * math.tau + math.pi / 4
        with placed((0.318 * math.cos(a), 0.318 * math.sin(a), 0.628), a):
            link(box(f'RCS{i}', (0.052, 0.050, 0.050), (0, 0, 0)), M['white'], bevel=0.008)
            link(box('RCSBand', (0.054, 0.052, 0.010), (0, 0, -0.012)), M['hullDark'], bevel=0.002)
            for d in ((1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1)):
                d = Vector(d)
                n = lathe('RCSn', [(0.0055, 0.0), (0.0050, 0.006), (0.0100, 0.024), (0.0085, 0.024), (0.0035, 0.008)], 12, cap_top=False)
                n.matrix_basis = Matrix.Translation(d * 0.026) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
                link(n, M['engine'])

    # Docking adapter + top deck.
    link(lathe('DockCollar', [(0.198, 0.858), (0.140, 0.873), (0.122, 0.890), (0.120, 0.930), (0.0, 0.930)], 36, cap_bottom=False), M['hullDark'], bevel=0.003)
    for z in (0.896, 0.914):
        link(lathe('DockHoop', [(0.120, z - 0.003), (0.125, z), (0.120, z + 0.003)], 36, cap_top=False, cap_bottom=False), M['steel'])
    link(lathe('DockRing', [(0.126, 0.930), (0.126, 0.946), (0.096, 0.946), (0.096, 0.932)], 36, cap_bottom=False, cap_top=False), M['hull'], bevel=0.002)
    link(cyl('DockHatch', 0.078, 0.010, 28, loc=(0, 0, 0.934)), M['white'], bevel=0.003)
    link(cyl('DockWindow', 0.020, 0.013, 16, loc=(0, 0, 0.935)), M['window'])
    for i in range(12):
        a = i / 12 * math.tau
        link(box('DockLatch', (0.010, 0.010, 0.010), (0.127 * math.cos(a), 0.127 * math.sin(a), 0.938), (0, 0, a)), M['steel'], bevel=0.0015)
    for i in range(3):
        a = i / 3 * math.tau
        o = box(f'DockGuide{i}', (0.007, 0.034, 0.036), (0.104 * math.cos(a), 0.104 * math.sin(a), 0.958), (0, -0.30, a))
        link(o, M['decal'], bevel=0.002)
    # Star trackers, lidar and a whip on the shoulder.
    for y in (-0.030, 0.030):
        link(cyl('Star', 0.011, 0.034, 14, loc=(-0.185, y, 0.872), rot=(0, -0.7, 0), r2=0.014), M['hullDark'], bevel=0.001)
    link(strut('Whip', (-0.12, 0.13, 0.86), (-0.14, 0.16, 1.05), 0.0022, 5), M['steel'])

    # Comms mast + high-gain dish, offset to the back.
    link(strut('Mast', (0.13, 0.13, 0.82), (0.15, 0.15, 0.985), 0.007, 10), M['hullDark'])
    link(strut('MastStay', (0.09, 0.165, 0.83), (0.145, 0.148, 0.945), 0.003, 5), M['steel'])
    with placed((0.15, 0.15, 0.995), 0.6):
        dish_antenna((0, 0, 0), 0.066, -0.75)
    for s, m in ((-1, M['red']), (1, M['green'])):
        link(box('NavBase', (0.016, 0.018, 0.016), (s * 0.310, 0.10, 0.612)), M['hullDark'], bevel=0.002)
        link(sphere('Nav', 0.009, (s * 0.322, 0.10, 0.614), 10, 6), m)
    # Landing lights under the cockpit.
    for x in (-0.085, 0.085):
        o = cyl('LandingLight', 0.017, 0.022, 16, loc=(x, -0.350, 0.452), rot=(math.pi / 2 - 0.6, 0, 0))
        link(o, M['hullDark'], bevel=0.002)
        link(cyl('LandingLens', 0.013, 0.025, 14, loc=(x, -0.351, 0.4513), rot=(math.pi / 2 - 0.6, 0, 0)), M['warm'])

    # Landing legs: 4 deployed legs between the bells, inverted tripod each.
    for i in range(4):
        a = i / 4 * math.tau + math.pi / 4
        c, s_ = math.cos(a), math.sin(a)
        foot = Vector((0.56 * c, 0.56 * s_, 0.022))
        hip = Vector((0.345 * c, 0.345 * s_, 0.425))
        knee = Vector((0.375 * c, 0.375 * s_, 0.318))
        side = Vector((-s_, c, 0)) * 0.105
        u = (foot - hip).normalized()
        # Primary strut: a telescoping shock absorber with collars, piston and a brake line.
        mid = hip.lerp(foot, 0.55)
        link(strut(f'LegUpper{i}', hip, mid, 0.0195, 16), M['white'], bevel=0.002)
        for t in (0.10, 0.30, 0.50):
            q = hip.lerp(foot, t)
            link(strut('LegHoop', q - u * 0.005, q + u * 0.005, 0.0222, 16), M['hullDark'] if t < 0.5 else M['decal'], bevel=0.0012)
        link(strut(f'LegLower{i}', mid, foot + Vector((0, 0, 0.025)), 0.0125, 14), M['steel'])
        link(strut(f'LegCollar{i}', mid - u * 0.012, mid + u * 0.014, 0.0235, 16), M['hullDark'], bevel=0.002)
        n = Vector((c, s_, 0)).cross(u).cross(u).normalized() * -0.024
        link(strut('BrakeLine', hip + n + u * 0.03, mid + n, 0.0028, 6), M['pipe'])
        # Secondary (drag) struts to the aeroshell rim, jointed at the lower collar.
        low = hip.lerp(foot, 0.86)
        link(strut('LowCollar', low - u * 0.010, low + u * 0.010, 0.0185, 14), M['hullDark'], bevel=0.002)
        for sgn in (-1, 1):
            p = knee + side * sgn
            link(strut(f'Drag{i}{sgn}', p, low, 0.0070, 8), M['hull'])
            link(strut('DragSleeve', p.lerp(low, 0.12), p.lerp(low, 0.5), 0.0098, 10), M['hullDark'])
            link(sphere('DragBall', 0.0135, p, 10, 6), M['steel'])
        link(box(f'Hip{i}', (0.052, 0.062, 0.056), hip, (0, 0, a)), M['hullDark'], bevel=0.007)
        link(cyl('HipPin', 0.012, 0.074, 12, loc=hip, rot=(math.pi / 2, 0, a)), M['steel'], bevel=0.002)
        # Footpad: ribbed dish on a ball joint, with a contact probe.
        with placed((foot.x, foot.y, 0), a):
            link(lathe(f'Footpad{i}', [(0.0, 0.0), (0.050, 0.003), (0.066, 0.012), (0.071, 0.021), (0.067, 0.023), (0.050, 0.013), (0.0, 0.012)], 28), M['hullDark'], smooth_angle=40)
            for k in range(8):
                b = k / 8 * math.tau
                link(box('PadRib', (0.042, 0.004, 0.010), (0.036 * math.cos(b), 0.036 * math.sin(b), 0.016), (0, -0.12, b)), M['steel'])
            link(lathe('PadRim', [(0.0715, 0.0195), (0.0715, 0.0235)], 28, cap_top=False, cap_bottom=False), M['decal'])
            link(sphere('PadBall', 0.0185, (0, 0, 0.030), 14, 8), M['steel'])


def main():
    reset()
    configure(tile=0.24, ao=0.12, ground=True, dust=0.10, split=0.0, wire=0.0)
    make_materials()
    build_lander()
    export_glb([join(PARTS, 'Lander')], 'lander.glb')
    if not DO_RENDER:
        return
    setup_render()
    # Hero: low three-quarter from the front-left, star behind the right shoulder.
    camera((-1.9, -2.6, 0.75), (0, 0, 0.48), lens=55)
    render('lander_hero')
    # Rear three-quarter from above: dish, docking ring, radiators.
    camera((2.3, 2.0, 1.9), (0, 0, 0.45), lens=55)
    render('lander_rear')


if __name__ == '__main__':
    main()
