"""
Orbital Dawn: satellites, the orbital shipyard and the recon penetrator probe.

Run headless (from the repo root):

    "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --factory-startup --python tools/blender/orbital.py

Outputs:
    src/models/orbital.glb.gz root meshes:
                               Sat_relay       communications relay
                               Sat_weathersat  weather satellite (high orbit)
                               Sat_powersat    microwave power-beaming satellite
                               Sat_mirror      orbital reflector (thin-film mirror)
                               Sat_telescope   space telescope (looks away from the planet)
                               Sat_shipyard    orbital shipyard cradle
                               Sat_shipyard_hull  the next ark under construction, aft at z = 0, nose at z = 5.4 (revealed in code)
                               Probe           recon penetrator, nose at y = 0, tail up +Y, 1 unit long
    docs/models/orbital_*.png preview renders

Contract (same as buildSatellite() in src/render/models.ts): three.js axes,
+Z along the flight path, +Y away from the planet (so nadir is -Y), about one
unit across (the shipyard about six long). One unit is 30 m for satellites
(SAT_KM), the shipyard is drawn three times larger, and the probe's unit is 3 m.
Same materials and look as the ark (tools/blender/ark.py).
"""

import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from common import *  # noqa: E402,F403
from mathutils import Euler  # noqa: E402
import ark  # noqa: E402
from ark import M, T, tcyl, tlathe, tbox, tstrut, polar, fit, tring, plates, rcs, handrail, F0, FY, _capsule_profile  # noqa: E402
import kit  # noqa: E402
from kit import window, door, louvre, dish_antenna, shutter, valve  # noqa: E402
from livery import stencil  # noqa: E402

ALONG_X = (0, math.pi / 2, 0)   # Blender rotation that lays a Z-axis primitive along three.js X
UPRIGHT = (0, 0, 0)             # Blender Z is three.js Y


def make_materials():
    ark.make_materials()
    M['film'] = mat('MirrorFilm', srgb(0xeef3f8), metal=0.55, rough=0.18)
    M['film']['double'] = True
    M['mesh'] = mat('ReflectorMesh', srgb(0xd8b46a), metal=0.9, rough=0.35)
    M['tile'] = mat('EmitterTile', srgb(0x2a2f38), metal=0.7, rough=0.35)
    M['tungsten'] = mat('Tungsten', srgb(0x55585c), metal=0.9, rough=0.35)
    M['black'] = mat('Baffle', srgb(0x0b0c0e), rough=0.9)
    M['lens'] = mat('Lens', srgb(0x10161e), metal=0.2, rough=0.05)


# ── helpers in three.js axes ──────────────────────────────────────────────

def ylathe(name, profile, sides, loc=(0, 0, 0), **kw):
    """Revolve (radius, y) around three.js Y."""
    o = lathe(name, profile, sides, **kw)
    o.location = T(*loc)
    return o


def xcyl(name, r, length, loc, sides=12):
    return cyl(name, r, length, sides, loc=T(*loc), rot=ALONG_X)


def ycyl(name, r, length, loc, sides=12, r2=None):
    return cyl(name, r, length, sides, loc=T(*loc), r2=r2)


def dish(name, r, depth, loc, rot, m, rim=True, ribs=8, feed=True):
    """Paraboloid dish (opening toward its local +Z) with backing ribs, a rim and a feed on a tripod."""
    with placed(matrix=Matrix.Translation(T(*loc)) @ Euler(rot).to_matrix().to_4x4()):
        n = 7
        prof = [(max(r * k / n, r * 0.01), depth * (k / n) ** 2) for k in range(n + 1)]
        back = [(q, z - r * 0.03) for q, z in reversed(prof)]
        link(lathe(name, prof + back, 36, cap_top=False, cap_bottom=False), m, smooth_angle=50)
        for k in range(ribs):
            a = k / ribs * math.tau
            sweep(f'{name}Rib', [(q * math.cos(a), q * math.sin(a), z - r * 0.055) for q, z in prof[::2] + [prof[-1]]], r * 0.018, M['truss'], 4, bend=r * 0.1)
        link(lathe(name + 'Hoop', [(r * 0.55, depth * 0.3 - r * 0.075), (r * 0.58, depth * 0.3 - r * 0.075), (r * 0.58, depth * 0.3 - r * 0.045), (r * 0.55, depth * 0.3 - r * 0.045)], 28, cap_top=False, cap_bottom=False), M['truss'])
        if rim:
            link(lathe(name + 'Rim', [(r * 0.995, depth - r * 0.03), (r * 1.025, depth - r * 0.03), (r * 1.025, depth + r * 0.012), (r * 0.995, depth + r * 0.012)], 36, cap_top=False, cap_bottom=False), M['hull'])
        if feed:
            for k in range(3):
                a = k / 3 * math.tau + 0.3
                link(strut(f'{name}Leg', (r * 0.7 * math.cos(a), r * 0.7 * math.sin(a), depth * 0.5), (0, 0, r * 0.72), r * 0.014, 4), M['truss'])
            link(cyl(f'{name}Feed', r * 0.075, r * 0.12, 14, loc=(0, 0, r * 0.70), r2=r * 0.045), M['foil'])
        link(cyl(f'{name}Hub', r * 0.16, r * 0.14, 14, loc=(0, 0, -r * 0.09)), M['hullDark'], bevel=r * 0.015)


def wing(prefix, x0, x1, width, z=0.0, y=0.0, cells=3, axis_x=True):
    """Solar wing from x0 to x1 (three.js X): framed panels, hinges, wiring behind, a rotary drive at the root."""
    span = x1 - x0
    step = span / cells
    for k in range(cells):
        cx = x0 + step * (k + 0.5)
        link(tbox(f'{prefix}Cell{k}', (abs(step) - 0.016, 0.006, width - 0.006), (cx, y + 0.001, z)), M['panel'])
        link(tbox(f'{prefix}Back{k}', (abs(step) - 0.018, 0.004, width - 0.010), (cx, y - 0.003, z)), M['radiator'])
        for s in (-1, 1):
            link(tbox(f'{prefix}FrameL{k}{s}', (abs(step) - 0.006, 0.010, 0.006), (cx, y, z + s * width / 2)), M['hull'])
            link(tbox(f'{prefix}FrameW{k}{s}', (0.006, 0.010, width), (cx + s * (abs(step) / 2 - 0.006), y, z)), M['hull'])
        link(tbox(f'{prefix}Spine{k}', (abs(step) - 0.016, 0.0075, 0.004), (cx, y + 0.0006, z)), M['hull'])
        if k:
            for s in (-1, 1):
                link(tcyl(f'{prefix}Hinge', 0.0065, 0.022, (x0 + step * k, y - 0.004, z + s * width * 0.33), 8), M['steel'])
        link(tbox(f'{prefix}Wire{k}', (abs(step), 0.003, 0.005), (cx, y - 0.0065, z + width * 0.22)), M['orange'])
    d = math.copysign(1, span)
    link(tstrut(f'{prefix}Yoke', (x0 - 0.06 * d, y, z), (x0 - 0.02 * d, y, z), 0.008), M['truss'])
    for s in (-1, 1):
        link(tstrut(f'{prefix}YokeV{s}', (x0 - 0.03 * d, y, z), (x0, y, z + s * width * 0.36), 0.005), M['truss'])
    link(xcyl(f'{prefix}Drive', 0.022, 0.026, (x0 - 0.062 * d, y, z), 16), M['hullDark'], bevel=0.003)
    link(xcyl(f'{prefix}DriveRing', 0.025, 0.008, (x0 - 0.052 * d, y, z), 16), M['steel'])


def bus(prefix, sx, sy, sz, loc=(0, 0, 0)):
    """Satellite bus: blanket-wrapped box between two decks, with radiators, corner posts, boxes and cabling."""
    x, y, z = loc
    link(tbox(f'{prefix}Bus', (sx, sy, sz), loc), M['foil'], bevel=0.010)
    for s in (-1, 1):
        for k in range(2):
            link(tbox(f'{prefix}Rad{s}{k}', (sx * 0.40, sy * 0.80, 0.008), (x + (k - 0.5) * sx * 0.44, y, z + s * (sz / 2 + 0.003))), M['radiator'], bevel=0.0015)
        for k in range(4):
            link(tbox(f'{prefix}RadPipe{s}{k}', (sx * 0.86, 0.005, 0.005), (x, y - sy * 0.3 + sy * 0.2 * k, z + s * (sz / 2 + 0.008))), M['steel'])
        link(tbox(f'{prefix}Deck{s}', (sx + 0.014, 0.012, sz + 0.014), (x, y + s * sy / 2, z)), M['hullDark'], bevel=0.002)
        # Blanket edge tapes and buttons on the flanks.
        for u in (-1, 1):
            link(tbox(f'{prefix}Post', (0.012, sy, 0.012), (x + s * sx / 2, y, z + u * sz / 2)), M['hullDark'], bevel=0.002)
            link(tbox(f'{prefix}Tape', (0.003, sy * 0.9, 0.006), (x + s * (sx / 2 + 0.001), y, z + u * sz * 0.22)), M['aerogel'])
        for k in range(3):
            q = (-0.33 + 0.33 * k) * sz
            link(tbox(f'{prefix}Unit{s}{k}', (0.016, sy * (0.22, 0.3, 0.18)[k], sz * 0.2), (x + s * (sx / 2 + 0.008), y - sy * (0.22, 0.1, 0.26)[k], z + q)), (M['hull'], M['hullDark'], M['white'])[(k + (s > 0)) % 3], bevel=0.003)
    # Top deck: propellant bottles, a cable loom, sun sensor.
    for s in (-1, 1):
        o = tlathe(f'{prefix}Bottle{s}', _capsule_profile(sx * 0.07, sz * 0.5, 4), 14, loc=(x + s * sx * 0.32, y + sy / 2 + 0.006 + sx * 0.06, z + sz * 0.12))
        link(o, M['white'])
        link(tbox(f'{prefix}Strap{s}', (sx * 0.16, sx * 0.15, 0.006), (x + s * sx * 0.32, y + sy / 2 + sx * 0.06, z + sz * 0.12)), M['steel'])
    sweep(f'{prefix}Loom', [T(x - sx * 0.1, y + sy / 2 + 0.010, z - sz * 0.42), T(x - sx * 0.1, y + sy / 2 + 0.010, z), T(x + sx * 0.12, y + sy / 2 + 0.010, z + sz * 0.1), T(x + sx * 0.12, y + sy / 2 + 0.010, z + sz * 0.4)], 0.0045, M['orange'], 6)


def thrusters(prefix, sx, sy, sz, loc=(0, 0, 0)):
    x, y, z = loc
    for i, (cx, cz) in enumerate([(-1, -1), (1, -1), (1, 1), (-1, 1)]):
        p = Vector((x + cx * (sx / 2 + 0.004), y + sy / 2 - 0.03, z + cz * (sz / 2 + 0.004)))
        link(tbox(f'{prefix}RcsPod{i}', (0.026, 0.026, 0.026), p), M['hull'], bevel=0.004)
        for d in ((cx, 0, 0), (0, 0, cz), (0, 1, 0)):
            d = Vector(d)
            n = cyl(f'{prefix}Rcs{i}', 0.004, 0.018, 10, r2=0.0095)
            v = Vector(T(*d))
            n.matrix_basis = Matrix.Translation(T(*(p + d * 0.020))) @ v.to_track_quat('Z', 'Y').to_matrix().to_4x4()
            link(n, M['engine'])


def star_trackers(prefix, loc):
    x, y, z = loc
    link(tbox(f'{prefix}StarBase', (0.12, 0.012, 0.045), (x, y + 0.010, z)), M['hullDark'], bevel=0.002)
    for i, dx in enumerate((-0.035, 0.035)):
        with placed(matrix=Matrix.Translation(T(x + dx, y + 0.012, z)) @ Matrix.Rotation(0.35 * (1 if dx > 0 else -1), 4, 'Y')):
            link(lathe(f'{prefix}Star{i}', [(0.014, 0), (0.014, 0.024), (0.022, 0.052), (0.019, 0.052), (0.012, 0.026)], 16, cap_top=False), M['hull'])
            link(cyl(f'{prefix}StarEye{i}', 0.012, 0.004, 12, loc=(0, 0, 0.026)), M['black'])


def nav_lights(prefix, half_span, y=0.0, z=0.0):
    link(sphere(f'{prefix}NavR', 0.01, T(-half_span, y, z), 10, 6), M['red'])
    link(sphere(f'{prefix}NavG', 0.01, T(half_span, y, z), 10, 6), M['navGreen'])


def boom(prefix, a, b, w=0.03, bays=5, r=0.0035):
    """Three-longeron deployable mast between two three.js points."""
    a, b = Vector(a), Vector(b)
    d = (b - a).normalized()
    n = d.orthogonal().normalized()
    m = d.cross(n)
    c = [(n * math.cos(k / 3 * math.tau) + m * math.sin(k / 3 * math.tau)) * w / 2 for k in range(3)]
    for k in range(3):
        j = (k + 1) % 3
        link(tstrut(f'{prefix}L{k}', a + c[k], b + c[k], r, 5), M['truss'])
        for i in range(bays + 1):
            p = a.lerp(b, i / bays)
            link(tstrut(f'{prefix}H', p + c[k], p + c[j], r * 0.6, 4), M['truss'])
            if i < bays:
                link(tstrut(f'{prefix}D', p + c[k], a.lerp(b, (i + 1) / bays) + c[j], r * 0.45, 4), M['steel'])


# ── Satellites ────────────────────────────────────────────────────────────

def sat_relay():
    bus('R', 0.3, 0.3, 0.34)
    thrusters('R', 0.3, 0.3, 0.34)
    star_trackers('R', (0.06, 0.15, -0.08))
    # Two solar wings on rotating yokes along the orbit normal.
    for s in (-1, 1):
        wing(f'RW{s}', s * 0.21, s * 0.82, 0.24, cells=4)
    # Big deployable mesh reflector toward the ground on a folding boom, feed horn at its focus.
    boom('RBoom', (0, -0.155, 0.10), (0, -0.30, 0.09), 0.05, 4, 0.005)
    dish('RDish', 0.32, 0.09, (0, -0.33, 0.06), (math.pi, 0, 0), M['mesh'], ribs=16)
    link(ycyl('RFeed', 0.02, 0.05, (0, -0.59, 0.06), 14, r2=0.032), M['hull'], bevel=0.002)
    for i in range(8):
        a = i / 8 * math.tau
        link(tbox('RHoopClip', (0.014, 0.018, 0.010), (0.327 * math.cos(a), -0.418, 0.06 + 0.327 * math.sin(a))), M['hullDark'], bevel=0.002)
    # Horn array on the flank for the regional beams.
    for i in range(3):
        for j in range(2):
            n = xcyl('RHorn', 0.012, 0.05, (0.178, 0.07 - i * 0.045, 0.09 + j * 0.045), 12)
            link(n, M['steel'])
    # Crosslink dishes fore and aft (to the ark and the other satellites), an omni whip on top.
    for s in (-1, 1):
        link(tstrut(f'RXMast{s}', (0.08, 0.06, s * 0.17), (0.08, 0.06, s * 0.24), 0.008), M['truss'])
        dish(f'RX{s}', 0.07, 0.025, (0.08, 0.06, s * 0.24), (s * math.pi / 2, 0, 0), M['hull'])
    link(tstrut('ROmni', (-0.08, 0.15, 0.05), (-0.08, 0.36, 0.05), 0.004, 5), M['hull'])
    link(sphere('ROmniTip', 0.012, T(-0.08, 0.37, 0.05), 8, 5), M['hull'])
    nav_lights('R', 0.83)


def sat_weathersat():
    # Tall bus with the imager looking down; one long wing on the sunward side, a trim sail on the other.
    bus('W', 0.32, 0.4, 0.3)
    thrusters('W', 0.32, 0.4, 0.3)
    star_trackers('W', (-0.05, 0.2, 0.06))
    # Imager: a baffled telescope barrel with a scan-mirror housing, pointed at the planet.
    link(tbox('WScan', (0.2, 0.1, 0.18), (0.0, -0.25, 0.0)), M['radiator'], bevel=0.008)
    for s in (-1, 1):
        link(tbox('WScanFrame', (0.206, 0.012, 0.186), (0.0, -0.25 + s * 0.04, 0.0)), M['hullDark'], bevel=0.002)
    link(ycyl('WTube', 0.075, 0.16, (0.0, -0.37, 0.0), 32), M['foil'])
    for y in (-0.31, -0.355, -0.40, -0.44):
        link(ylathe('WHoop', [(0.075, y - 0.004), (0.080, y - 0.004), (0.080, y + 0.004), (0.075, y + 0.004)], 32, cap_top=False, cap_bottom=False), M['steel'])
    link(ylathe('WBaffle', [(0.066, -0.448), (0.066, -0.50), (0.080, -0.50), (0.080, -0.44)], 32, cap_top=False, cap_bottom=False), M['black'])
    link(ycyl('WLens', 0.066, 0.006, (0.0, -0.452, 0.0), 32), M['lens'])
    link(ycyl('WSecondary', 0.018, 0.012, (0.0, -0.488, 0.0), 14), M['black'])
    for i in range(3):
        a = i / 3 * math.tau
        link(tstrut('WSpider', (0.066 * math.cos(a), -0.488, 0.066 * math.sin(a)), (0, -0.488, 0), 0.0025, 4), M['black'])
    door_ = tbox('WCover', (0.15, 0.006, 0.15), (0.14, -0.515, 0.0))
    door_.rotation_euler = (0, 0.7, 0)
    link(door_, M['hull'], bevel=0.003)
    # Sounder and the lightning mapper.
    link(tbox('WSounder', (0.11, 0.12, 0.12), (0.12, -0.24, -0.1)), M['radiator'], bevel=0.005)
    link(ycyl('WSounderEye', 0.03, 0.03, (0.12, -0.31, -0.1), 14), M['black'])
    link(ycyl('WMapper', 0.035, 0.08, (-0.11, -0.24, 0.09), 14), M['hull'])
    link(ycyl('WMapperEye', 0.028, 0.008, (-0.11, -0.285, 0.09), 14), M['lens'])
    # Single long solar wing.
    wing('WW', -0.22, -1.0, 0.26, y=0.04, cells=5)
    # Solar-pressure trim sail on a boom, and a magnetometer boom.
    boom('WSailBoom', (0.17, 0.08, 0.0), (0.59, 0.12, 0.0), 0.024, 9, 0.003)
    link(tbox('WSail', (0.18, 0.003, 0.24), (0.68, 0.12, 0.0)), M['foil'])
    for s in (-1, 1):
        link(tbox('WSailEdgeL', (0.188, 0.007, 0.006), (0.68, 0.12, s * 0.12)), M['hull'])
        link(tbox('WSailEdgeW', (0.006, 0.007, 0.24), (0.68 + s * 0.091, 0.12, 0)), M['hull'])
        link(tstrut('WSailStay', (0.59, 0.121, 0), (0.77, 0.123, s * 0.118), 0.0025, 4), M['truss'])
    boom('WMagBoom', (0.0, 0.2, -0.15), (0.0, 0.61, -0.415), 0.018, 11, 0.0022)
    link(tbox('WMag', (0.03, 0.03, 0.03), (0.0, 0.63, -0.43)), M['hullDark'], bevel=0.004)
    # Downlink dish.
    link(tstrut('WDishMast', (0.1, -0.2, 0.15), (0.14, -0.27, 0.22), 0.005), M['truss'])
    dish('WDish', 0.07, 0.025, (0.14, -0.27, 0.22), (math.radians(150), 0, 0), M['hull'])
    nav_lights('W', 1.0, 0.04)


def sat_powersat():
    # Microwave power-beaming satellite: it takes the ark's beamed power on a rectenna up top
    # and re-transmits it to the ground from a big phased array underneath. The waste heat
    # goes out through radiator wings edge-on to the planet.
    bus('P', 0.34, 0.24, 0.34, (0, 0.06, 0))
    thrusters('P', 0.34, 0.24, 0.34, (0, 0.06, 0))
    # Transmitter: square array of emitter tiles with a gold rim, facing the ground.
    n, size = 8, 1.1
    step = size / n
    link(tbox('PArrayBack', (size + 0.04, 0.03, size + 0.04), (0, -0.1, 0)), M['hullDark'], bevel=0.006)
    for i in range(n):
        for j in range(n):
            x = -size / 2 + step * (i + 0.5)
            z = -size / 2 + step * (j + 0.5)
            link(tbox(f'PTile{i}{j}', (step - 0.010, 0.012, step - 0.010), (x, -0.12, z)), M['tile'], bevel=0.003)
            for u in (-1, 1):
                for v in (-1, 1):
                    link(ycyl('PPatch', 0.017, 0.006, (x + u * step * 0.22, -0.1275, z + v * step * 0.22), 8), M['mesh'])
            # Behind each tile: its amplifier box and heat spreader.
            if (i + j) % 2:
                link(tbox('PAmp', (step * 0.5, 0.014, step * 0.36), (x, -0.080, z)), M['hull'] if i % 2 else M['foil'], bevel=0.002)
    for k in range(5):
        q = -size / 2 + size * k / 4
        link(tbox('PSparX', (size + 0.04, 0.012, 0.010), (0, -0.079, q)), M['truss'])
        link(tbox('PSparZ', (0.010, 0.012, size + 0.04), (q, -0.079, 0)), M['truss'])
    for s in (-1, 1):
        link(tbox(f'PRimX{s}', (size + 0.06, 0.036, 0.018), (0, -0.108, s * (size / 2 + 0.022))), M['foil'], bevel=0.003)
        link(tbox(f'PRimZ{s}', (0.018, 0.036, size + 0.06), (s * (size / 2 + 0.022), -0.108, 0)), M['foil'], bevel=0.003)
    # Struts from the bus to the array.
    for i, (cx, cz) in enumerate([(-1, -1), (1, -1), (1, 1), (-1, 1)]):
        link(tstrut(f'PStrut{i}', (cx * 0.15, -0.06, cz * 0.15), (cx * 0.42, -0.085, cz * 0.42), 0.008), M['truss'])
    # Receiving rectenna on a short mast, facing up toward the ark.
    link(tstrut('PRxMast', (0, 0.18, 0), (0, 0.3, 0), 0.016), M['truss'])
    link(ycyl('PRx', 0.26, 0.012, (0, 0.31, 0), 40), M['hullDark'])
    link(ylathe('PRxRim', [(0.258, 0.300), (0.268, 0.300), (0.268, 0.324), (0.258, 0.324)], 40, cap_top=False, cap_bottom=False), M['hull'])
    for i in range(6):
        a = i / 6 * math.tau
        link(tstrut('PRxStay', (0, 0.22, 0), (0.22 * math.cos(a), 0.303, 0.22 * math.sin(a)), 0.004, 5), M['truss'])
    for k in range(7):
        x = -0.21 + k * 0.07
        link(tbox('PRxCol', (0.004, 0.007, 2 * math.sqrt(0.26 ** 2 - x * x) - 0.02), (x, 0.319, 0)), M['steel'])
    for k in range(9):
        z = -0.24 + k * 0.06
        w = 2 * math.sqrt(max(0.0, 0.26 ** 2 - z ** 2)) - 0.02
        if w > 0.02:
            link(tbox(f'PRxRow{k}', (w, 0.006, 0.006), (0, 0.32, z)), M['foil'])
    # Radiator wings: pumped loops out to big white panels, edge-on to the ground and the beam.
    for s in (-1, 1):
        link(tstrut(f'PLoop{s}', (s * 0.17, 0.06, 0), (s * 0.32, 0.06, 0), 0.014), M['hullDark'])
        for k in range(3):
            x = s * (0.42 + k * 0.24)
            link(tbox(f'PRad{s}{k}', (0.225, 0.24, 0.006), (x, 0.08, 0.0)), M['radiator'])
            for q in range(6):
                link(tbox(f'PRadPipe{s}{k}', (0.225, 0.004, 0.010), (x, -0.02 + q * 0.04, 0.0)), M['aerogel'])
            for y in (-0.042, 0.202):
                link(xcyl(f'PRadHead{s}{k}', 0.008, 0.236, (x, y, 0.0), 10), M['steel'])
            link(tbox(f'PRadEdge{s}{k}', (0.008, 0.25, 0.012), (x + s * 0.117, 0.08, 0)), M['hullDark'])
    # Housekeeping solar wings fore and aft.
    for s in (-1, 1):
        link(tstrut(f'PSWBoom{s}', (0, 0.12, s * 0.17), (0, 0.12, s * 0.28), 0.008), M['truss'])
        for k in range(2):
            z = s * (0.36 + k * 0.17)
            link(tbox(f'PSW{s}{k}', (0.5, 0.006, 0.15), (0, 0.121, z)), M['panel'])
            link(tbox(f'PSWF{s}{k}', (0.500, 0.004, 0.150), (0, 0.117, z)), M['radiator'])
            for q in range(6):
                link(tbox('PSWRib', (0.005, 0.010, 0.158), (-0.253 + q * 0.1012, 0.12, z)), M['hull'])
            for u in (-1, 1):
                link(tbox('PSWEdge', (0.511, 0.010, 0.005), (0, 0.12, z + u * 0.0775)), M['hull'])
    nav_lights('P', 1.04, 0.08)


def sat_mirror():
    # A thin-film reflector about 100 m across: sixteen slightly canted gores on radial
    # booms, a stiffening rim, tip vanes for attitude, and the small control bus at the hub.
    R, sag, gores = 1.6, 0.14, 16
    for g in range(gores):
        a0 = g / gores * math.tau
        a1 = (g + 1) / gores * math.tau
        bm = bmesh.new()
        rings = 6
        cols = 6
        grid = []
        for i in range(rings + 1):
            r = 0.1 + (R - 0.1) * i / rings
            row = []
            for j in range(cols + 1):
                a = a0 + (a1 - a0) * (0.012 + 0.976 * j / cols)
                # Paraboloid with a slight billow between booms.
                billow = 0.012 * math.sin(math.pi * j / cols) * (r / R)
                y = 0.3 + sag * (r / R) ** 2 - billow
                row.append(bm.verts.new(T(r * math.cos(a), y, r * math.sin(a))))
            grid.append(row)
        for i in range(rings):
            for j in range(cols):
                bm.faces.new((grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]))
        o = mesh_obj(f'MGore{g}', bm)
        link(o, M['film'], smooth_angle=180)
    for g in range(gores):
        a = g / gores * math.tau
        pts = [(0.1 + (R - 0.1) * k / 6) for k in range(7)]
        for k in range(6):
            r0, r1 = pts[k], pts[k + 1]
            link(tstrut(f'MBoom{g}{k}', (r0 * math.cos(a), 0.3 + sag * (r0 / R) ** 2 - 0.006, r0 * math.sin(a)),
                        (r1 * math.cos(a), 0.3 + sag * (r1 / R) ** 2 - 0.006, r1 * math.sin(a)), 0.01, 4), M['truss'])
    # Stay cables from a mast under the hub keep the booms from flexing; battens hold the film's edges.
    for g in range(gores):
        a = g / gores * math.tau
        for q in (0.55, 0.98):
            link(tstrut('MStay', (0, -0.02, 0), (R * q * math.cos(a), 0.3 + sag * q * q - 0.010, R * q * math.sin(a)), 0.0022, 4), M['steel'])
        link(tbox('MBoomTip', (0.036, 0.030, 0.036), (R * math.cos(a), 0.3 + sag, R * math.sin(a)), 0), M['hullDark'], bevel=0.004)
        for q in (0.4, 0.7):
            pts = [(R * q * math.cos(a + j / 4 * math.tau / gores), 0.3 + sag * q * q - 0.004 - 0.012 * q * math.sin(math.pi * j / 4), R * q * math.sin(a + j / 4 * math.tau / gores)) for j in range(5)]
            for u, v in zip(pts, pts[1:]):
                link(tstrut('MBatten', u, v, 0.0030, 4), M['hull'])
    rim = lathe('MRim', [(R - 0.01, -0.01), (R + 0.01, -0.01), (R + 0.01, 0.01), (R - 0.01, 0.01)], 64, cap_top=False, cap_bottom=False)
    rim.location = T(0, 0.3 + sag, 0)
    link(rim, M['truss'])
    for i in range(4):
        a = i / 4 * math.tau + math.pi / gores
        vane = tbox(f'MVane{i}', (0.16, 0.004, 0.12), (math.cos(a) * (R + 0.1), 0.3 + sag, math.sin(a) * (R + 0.1)))
        vane.rotation_euler = (0, 0, -a)
        link(vane, M['foil'])
    # Hub and bus under the film.
    link(ycyl('MHub', 0.12, 0.05, (0, 0.28, 0), 20), M['hullDark'])
    bus('M', 0.2, 0.18, 0.2, (0, 0.14, 0))
    star_trackers('M', (0.05, 0.05, 0.0))
    link(tstrut('MAnt', (0, 0.05, 0), (0, -0.05, 0), 0.006), M['truss'])
    dish('MDish', 0.06, 0.02, (0, -0.06, 0), (math.pi, 0, 0), M['hull'])
    for s in (-1, 1):
        wing(f'MW{s}', s * 0.12, s * 0.42, 0.12, y=0.12, cells=2)
    for i in range(4):
        a = i / 4 * math.tau
        link(sphere(f'MLight{i}', 0.018, T(math.cos(a) * (R + 0.02), 0.3 + sag + 0.02, math.sin(a) * (R + 0.02)), 8, 5), M['red'] if i % 2 else M['navGreen'])


def sat_telescope():
    # Survey telescope: a hooded barrel looking away from the planet, a flat sunshield standing
    # off its sunward side with solar cells on the outer face, and the cold radiators opposite.
    bus('T', 0.36, 0.2, 0.36, (0, -0.3, 0))
    thrusters('T', 0.36, 0.2, 0.36, (0, -0.3, 0))
    for i in range(3):
        for u in (-1, 1):
            a, b = i / 3 * math.tau + 0.5, i / 3 * math.tau + 0.5 + u * 0.42
            link(tstrut(f'TBipod{i}{u}', (0.15 * math.cos(b), -0.2, 0.15 * math.sin(b)), (0.15 * math.cos(a), -0.1, 0.15 * math.sin(a)), 0.007, 6), M['truss'])
    # Instrument bay behind the main mirror, then the barrel in its blanket.
    link(ylathe('TBay', [(0.10, -0.13), (0.172, -0.11), (0.180, -0.02), (0.180, 0.03)], 36, cap_top=False), M['hullDark'], smooth_angle=40)
    for k in range(6):
        a = k / 6 * math.tau + 0.2
        box = tbox(f'TInst{k}', (0.05, 0.07, 0.07), (0.185 * math.cos(a), -0.055, 0.185 * math.sin(a)))
        box.rotation_euler = (0, 0, -a)
        link(box, (M['hull'], M['radiator'], M['white'])[k % 3], bevel=0.005)
    link(ylathe('TBarrel', [(0.176, 0.03), (0.176, 0.60)], 40, cap_top=False, cap_bottom=False), M['foil'], smooth_angle=40)
    for y in (0.03, 0.17, 0.31, 0.45, 0.60):
        link(ylathe('THoop', [(0.176, y - 0.007), (0.186, y - 0.007), (0.186, y + 0.007), (0.176, y + 0.007)], 40, cap_top=False, cap_bottom=False), M['hull'], smooth_angle=40)
    for k in range(8):
        a = k / 8 * math.tau
        link(tstrut(f'TRib{k}', (0.182 * math.cos(a), 0.03, 0.182 * math.sin(a)), (0.182 * math.cos(a), 0.60, 0.182 * math.sin(a)), 0.004, 5), M['steel'])
    # Hood cut on a slant, longer on the sunward side (-X), black inside.
    R, n = 0.176, 40
    lip = lambda a: 0.70 - 0.10 * math.cos(a)
    for name, r, m, flip in (('THood', R, M['hull'], False), ('THoodIn', R - 0.006, M['black'], True)):
        bm = bmesh.new()
        lo = [bm.verts.new(T(r * math.cos(k / n * math.tau), 0.60 if not flip else 0.05, r * math.sin(k / n * math.tau))) for k in range(n)]
        hi = [bm.verts.new(T(r * math.cos(k / n * math.tau), lip(k / n * math.tau), r * math.sin(k / n * math.tau))) for k in range(n)]
        for k in range(n):
            j = (k + 1) % n
            q = (lo[k], hi[k], hi[j], lo[j])
            bm.faces.new(q[::-1] if flip else q)
        link(mesh_obj(name, bm), m, smooth_angle=40)
    for k in range(n):
        a, b = k / n * math.tau, (k + 1) / n * math.tau
        link(tstrut('TLip', (R * math.cos(a), lip(a), R * math.sin(a)), (R * math.cos(b), lip(b), R * math.sin(b)), 0.006, 5), M['orange'])
    # Main mirror at the bottom, the second one on its spider.
    link(ylathe('TMirror', [(0.03, 0.075), (0.10, 0.082), (0.165, 0.10), (0.165, 0.06), (0.03, 0.06)], 40, cap_top=False, cap_bottom=False), M['film'], smooth_angle=50)
    link(ycyl('TSecond', 0.04, 0.04, (0, 0.54, 0), 20), M['black'])
    for k in range(3):
        a = k / 3 * math.tau + 0.3
        vane = tbox(f'TSpider{k}', (0.13, 0.014, 0.004), (0.105 * math.cos(a), 0.54, 0.105 * math.sin(a)))
        vane.rotation_euler = (0, 0, -a)
        link(vane, M['black'])
    # The aperture door, folded back on its hinge.
    with placed(matrix=Matrix.Translation(T(0.185, 0.60, 0)) @ Matrix.Rotation(math.radians(-24), 4, 'Y')):
        link(tbox('TDoor', (0.012, 0.32, 0.30), (0.02, 0.17, 0)), M['hull'], bevel=0.004)
        link(tbox('TDoorIn', (0.004, 0.28, 0.26), (0.012, 0.17, 0)), M['black'])
        for s in (-1, 1):
            link(tcyl('THinge', 0.012, 0.05, (0.006, 0.005, s * 0.09), 10), M['steel'])
    # Sunshield: three layers held apart by struts, cells on the outside.
    for i, (x, w, h, m) in enumerate(((-0.30, 0.62, 0.86, M['foil']), (-0.275, 0.58, 0.82, M['film']), (-0.25, 0.54, 0.78, M['foil']))):
        link(tbox(f'TShield{i}', (0.004, h, w), (x, 0.17, 0)), m)
    for u in (-1, 1):
        link(tbox('TShieldEdgeV', (0.016, 0.87, 0.012), (-0.30, 0.17, u * 0.312)), M['hull'], bevel=0.002)
        link(tbox('TShieldEdgeH', (0.016, 0.012, 0.63), (-0.30, 0.17 + u * 0.432, 0)), M['hull'], bevel=0.002)
        for y in (-0.10, 0.17, 0.45):
            link(tstrut('TStand', (-0.298, y, u * 0.24), (-0.15, y, u * 0.09), 0.006, 6), M['truss'])
    for i in range(3):
        for j in range(4):
            link(tbox(f'TCell{i}{j}', (0.006, 0.196, 0.188), (-0.306, -0.13 + j * 0.2, (i - 1) * 0.196)), M['panel'])
    # Cold side: finned radiators, star trackers, the dish that talks to the ark.
    for k in range(5):
        link(tbox(f'TFin{k}', (0.09, 0.30, 0.005), (0.225, 0.22, -0.10 + k * 0.05)), M['radiator'], bevel=0.001)
    link(tbox('TFinRoot', (0.012, 0.32, 0.24), (0.188, 0.22, 0)), M['hullDark'], bevel=0.002)
    star_trackers('T', (0.10, -0.2, 0.13))
    link(tstrut('TDishMast', (0.12, -0.38, 0.1), (0.2, -0.5, 0.16), 0.007), M['truss'])
    dish('TDish', 0.10, 0.035, (0.2, -0.5, 0.16), (math.radians(150), 0, 0), M['hull'])
    nav_lights('T', 0.205, -0.36)


def sat_shipyard():
    # Open truss cradle 6 long; the new ark grows inside it (added in code from the ark model).
    w, L = 0.7, 6.0
    corners = [(w, w), (-w, w), (-w, -w), (w, -w)]
    for i, (x, y) in enumerate(corners):
        link(tstrut(f'YLong{i}', (x, y, -L / 2), (x, y, L / 2), 0.035, 6), M['truss'])
    bays = 10
    for k in range(bays + 1):
        z = -L / 2 + L * k / bays
        for i in range(4):
            (xa, ya), (xb, yb) = corners[i], corners[(i + 1) % 4]
            link(tstrut(f'YFrame{k}{i}', (xa, ya, z), (xb, yb, z), 0.022, 4), M['truss'])
            if k < bays:
                zn = -L / 2 + L * (k + 1) / bays
                a, b = ((xa, ya, z), (xb, yb, zn)) if k % 2 else ((xb, yb, z), (xa, ya, zn))
                link(tstrut(f'YDiag{k}{i}', a, b, 0.014, 4), M['truss'])
                link(tstrut(f'YDiax{k}{i}', (a[0] if False else (xb if k % 2 else xa), yb if k % 2 else ya, z), (xa if k % 2 else xb, ya if k % 2 else yb, zn), 0.011, 4), M['truss'])
        # Node blocks at the corners.
        for i, (x, y) in enumerate(corners):
            link(tbox(f'YNode{k}{i}', (0.09, 0.09, 0.09), (x, y, z)), M['hullDark'], bevel=0.01)
    # Floodlights on every other frame, pointing in.
    for k in range(0, bays + 1, 2):
        z = -L / 2 + L * k / bays
        for i, (x, y) in enumerate(corners):
            link(tbox(f'YFloodBox{k}{i}', (0.08, 0.08, 0.05), (x * 0.92, y * 0.92, z + 0.06)), M['hullDark'], bevel=0.008)
            link(tbox(f'YFlood{k}{i}', (0.056, 0.056, 0.036), (x * 0.875, y * 0.875, z + 0.06)), M['warm'])
    # Work decks, cable runs and handrails along the longerons.
    for s in (-1, 1):
        for k in range(5):
            z = -2.4 + k * 1.2
            link(tbox('YDeck', (0.16, 0.012, 0.9), (s * (w + 0.12), -w, z)), M['hullDark'], bevel=0.003)
            for u in (0.05, 0.19):
                for h in (0.06, 0.11):
                    link(tstrut('YRail', (s * (w + u), -w + h, z - 0.44), (s * (w + u), -w + h, z + 0.44), 0.005, 4), M['yellow'])
                for q in range(4):
                    zz = z - 0.42 + q * 0.28
                    link(tstrut('YPost', (s * (w + u), -w, zz), (s * (w + u), -w + 0.11, zz), 0.005, 4), M['yellow'])
            link(tbox('YLocker', (0.10, 0.12, 0.16), (s * (w + 0.12), -w + 0.066, z + 0.2)), (M['white'], M['orange'], M['blue'], M['hull'], M['foil'])[k], bevel=0.01)
        for q, m in ((0.045, M['blue']), (0.075, M['pipe']), (0.105, M['aerogel'])):
            link(tstrut('YLine', (s * (w - q), w + 0.035, -L / 2), (s * (w - q), w + 0.035, L / 2), 0.012, 8), m)
    # Module racks waiting outside: spare tanks and plate stock.
    for k in range(3):
        link(tlathe('YSpare', _capsule_profile(0.10, 0.62, 5), 20, loc=(-w - 0.24, 0.32 - k * 0.24, -0.6)), M['white'] if k != 1 else M['foil'])
        for q in (-0.78, -0.42):
            link(tbox('YRack', (0.28, 0.02, 0.03), (-w - 0.16, 0.21 - k * 0.24, q)), M['truss'])
    for k in range(6):
        link(tbox('YPlate', (0.014, 0.44, 0.66), (-w - 0.10 - k * 0.028, 0, 0.75)), M['hull'] if k % 2 else M['steel'], bevel=0.002)
    for q in (0.5, 1.0):
        link(tbox('YPlateRack', (0.26, 0.03, 0.03), (-w - 0.13, -0.235, q)), M['orange'])
    # Two pressurised work pods outside the cradle, joined by a tunnel to a node.
    link(tcyl('YNodeHab', 0.26, 0.78, (1.15, 0, 0), 32), M['hull'], bevel=0.02)
    with placed(matrix=Matrix.Translation(T(1.15, 0, 0))):
        plates('YNodeP', 0.262, -0.36, 0.36, 8, 1, t=0.012, gap=0.018, sub=4)
        for s in (-1, 1):
            tring('YNodeRing', 0.262, s * 0.375, 0.03, 0.022, 32, M['hullDark'])
    for s in (-1, 1):
        z = s * 1.6
        with placed(matrix=Matrix.Translation(T(1.15, 0, z))):
            link(tcyl(f'YPod{s}', 0.33, 1.6, (0, 0, 0), 36), M['hull'], bevel=0.02)
            plates(f'YPodP{s}', 0.333, -0.78, 0.78, 10, 2, t=0.013, gap=0.018, sub=4, skip=tuple((k, i) for k in range(2) for i in (0, 9)))
            for k in range(3):
                tring(f'YPodBand{s}{k}', 0.336, -0.78 + k * 0.78, 0.030, 0.020, 36, M['orange'] if k == 1 else M['hullDark'])
            with placed(matrix=facing(T(0.24, 0.258, 0.4), T(0.7, 0.72, 0), T(-0.72, 0.7, 0))):
                stencil('YARD', 0.11, at=(0, -0.004, 0))
            e = 1 if s > 0 else -1
            cap = [(0.33, 0.80), (0.30, 0.90), (0.20, 0.98), (0.10, 1.01), (0.0, 1.02)]
            c = tlathe(f'YPodCap{s}', cap, 36, cap_bottom=False)
            if s < 0:
                c.rotation_euler = (-math.pi / 2, 0, 0)
            link(c, M['quilt'], smooth_angle=50)
            link(tcyl('YPodHatch', 0.085, 0.05, (0, 0, e * 1.02), 20), M['hullDark'], bevel=0.008)
            for k in range(4):
                with fit((0.334, 0.0, -0.585 + k * 0.39), (1, 0, 0), 2.6):
                    window(F0, FY, 0.062, 0.050, M['window'] if (k + s) % 3 else M['warm'])
            for i, a in enumerate((1.0, 2.2)):
                handrail(polar(0.352, a, -0.6), polar(0.352, a, 0.6), (math.cos(a), math.sin(a), 0), 0.05, 8)
            link(tbox('YPodRad', (0.02, 0.36, 1.1), (0, -0.52, 0)), M['radiator'])
            for q in (-0.4, 0.4):
                link(tstrut('YPodRadLeg', (0, -0.32, q), (0, -0.40, q), 0.018, 8), M['steel'])
    link(tstrut('YTunnel', (0.7, 0, 0), (0.92, 0, 0), 0.1, 12), M['hull'])
    # Docking port and solar wings on the far side; radiators on top.
    link(xcyl('YDock', 0.12, 0.2, (1.47, 0, 0), 24), M['hullDark'], bevel=0.012)
    link(xcyl('YDockRing', 0.135, 0.04, (1.55, 0, 0), 24), M['steel'], bevel=0.006)
    for s in (-1, 1):
        z = -2.6
        link(tstrut(f'YWingBoom{s}', (s * 0.7, 0, z), (s * 1.05, 0, z), 0.03), M['truss'])
        for k in range(4):
            x = s * (1.18 + k * 0.42)
            for u in (-1, 1):
                link(tbox(f'YWing{s}{k}{u}', (0.385, 0.012, 0.38), (x, 0.002, z + u * 0.2)), M['panel'])
            link(tbox(f'YWingF{s}{k}', (0.385, 0.010, 0.78), (x, -0.006, z)), M['radiator'])
            for u in (-1, 0, 1):
                link(tbox('YWingRail', (0.41, 0.024, 0.016), (x, 0, z + u * 0.4)), M['hull'])
            link(tbox('YWingRib', (0.016, 0.024, 0.81), (x - s * 0.205, 0, z)), M['hull'])
    for k in range(3):
        z = 1.0 + k * 0.6
        link(tstrut(f'YRadMast{k}', (0, 0.7, z), (0, 0.95, z), 0.02), M['truss'])
        for u in (-1, 0, 1):
            link(tbox(f'YRad{k}{u}', (0.29, 0.5, 0.012), (u * 0.3, 1.2, z)), M['radiator'])
        for q in range(5):
            link(tbox('YRadPipe', (0.9, 0.010, 0.022), (0, 1.0 + q * 0.1, z)), M['aerogel'])
        for h in (0.945, 1.455):
            link(xcyl('YRadHead', 0.018, 0.94, (0, h, z), 10), M['steel'])
    # Two robot arms riding the top longerons.
    for s in (-1, 1):
        x, z = s * 0.7, s * 1.2
        link(tbox(f'YArmBase{s}', (0.14, 0.07, 0.22), (x, 0.765, z)), M['orange'], bevel=0.012)
        link(ycyl(f'YArmTurn{s}', 0.055, 0.06, (x, 0.82, z), 18), M['hullDark'], bevel=0.008)
        p = [(x, 0.85, z), (x * 0.7, 1.25, z + 0.25), (x * 0.2, 0.9, z + 0.6), (x * 0.2, 0.76, z + 0.62)]
        for i, r in enumerate((0.032, 0.027, 0.018)):
            a, b = Vector(p[i]), Vector(p[i + 1])
            link(tstrut(f'YArm{s}{i}', a, b, r, 14), M['hull'])
            for t in (0.2, 0.8):
                q = a.lerp(b, t)
                d = (b - a).normalized() * 0.012
                link(tstrut('YArmBand', q - d, q + d, r * 1.2, 14), M['orange'] if t < 0.5 else M['hullDark'])
            link(sphere(f'YArmJ{s}{i}', r * 1.6, T(*b), 14, 8), M['hullDark'])
        for u in (-1, 1):
            link(tstrut('YGrip', p[3], (x * 0.2 + u * 0.03, 0.69, z + 0.62), 0.008, 6), M['steel'])
        link(tbox('YArmLamp', (0.03, 0.03, 0.03), (x * 0.2 + 0.03, 0.80, z + 0.64)), M['warm'])
    # Station lights at the ends.
    for i, (x, y) in enumerate(corners):
        link(sphere(f'YNav{i}', 0.04, T(x, y, L / 2 + 0.04), 8, 5), M['red'] if x < 0 else M['navGreen'])


def yard_hull():
    # The next ark as it takes shape in the cradle, aft end at z = 0, nose at z = 5.4:
    # engine, reactor behind its shadow shield, hydrogen tanks round the keel, the
    # water-walled habitat drum and the command section. Revealed aft to nose in code.
    prof = [(0.34, 0.0), (0.285, 0.09), (0.22, 0.2), (0.15, 0.31), (0.1, 0.42), (0.12, 0.5)]
    link(tlathe('HEngine', prof + [(r - 0.012, z) for r, z in reversed(prof)], 40, cap_bottom=False, cap_top=False), M['engine'], smooth_angle=50)
    for r, z in prof[:4]:
        tring('HHoop', r, z + 0.012, 0.016, 0.014, 40, M['steel'])
    for i in range(20):
        a = i / 20 * math.tau
        for (r0, z0), (r1, z1) in zip(prof[:4], prof[1:5]):
            link(tstrut('HTube', polar(r0, a, z0), polar(r1, a, z1), 0.007, 4), M['engine'])
    link(tcyl('HThrust', 0.2, 0.2, (0, 0, 0.6), 24), M['hullDark'], bevel=0.015)
    for i in range(3):
        a = i / 3 * math.tau
        link(tcyl('HPump', 0.05, 0.16, polar(0.19, a, 0.50), 16), M['engine'], bevel=0.008)
        sweep('HPumpLine', [T(*polar(0.19, a, 0.42)), T(*polar(0.2, a + 0.3, 0.36)), T(*polar(0.14, a + 0.6, 0.36))], 0.016, M['pipe'], 8)
    link(tcyl('HReactor', 0.25, 0.4, (0, 0, 0.9), 28), M['foil'], bevel=0.02)
    for z in (0.74, 0.9, 1.06):
        tring('HReactorHoop', 0.25, z, 0.02, 0.014, 28, M['steel'])
    for i in range(8):
        a = i / 8 * math.tau
        link(tcyl('HDrum', 0.026, 0.3, polar(0.265, a, 0.9), 10), M['hullDark'])
    link(tlathe('HShield', [(0.0, 1.1), (0.34, 1.1), (0.38, 1.16), (0.38, 1.2), (0.0, 1.2)], 40), M['hullDark'], bevel=0.008)
    # Keel truss runs the whole length.
    c = [(0.12, 0.12), (-0.12, 0.12), (-0.12, -0.12), (0.12, -0.12)]
    for i, (x, y) in enumerate(c):
        link(tstrut(f'HKeel{i}', (x, y, 0.5), (x, y, 5.2), 0.016, 6), M['truss'])
        link(tstrut('HLine', (x * 0.6, y * 0.6, 1.2), (x * 0.6, y * 0.6, 4.7), 0.014, 6), (M['blue'], M['pipe'], M['aerogel'], M['steel'])[i])
        xb, yb = c[(i + 1) % 4]
        for k in range(12):
            z = 0.6 + k * 0.4
            link(tstrut(f'HKeelFrame{k}', (x, y, z), (xb, yb, z), 0.011, 4), M['truss'])
            if z < 4.6 and not 1.2 < z < 3.0:
                link(tstrut('HKeelDiag', (x, y, z), (xb, yb, z + 0.4), 0.008, 4), M['truss'])
    # Four hydrogen tanks around the keel.
    for i in range(4):
        a = i / 4 * math.tau + math.pi / 4
        x, y = 0.3 * math.cos(a), 0.3 * math.sin(a)
        link(tlathe(f'HTank{i}', _capsule_profile(0.17, 1.80, 6), 28, loc=(x, y, 2.2)), M['quilt'] if i != 2 else M['foil'])
        for k in range(4):
            tring(f'HTankBand{i}{k}', 0.17, 1.55 + k * 0.4333, 0.022, 0.008, 28, M['orange'] if k == 1 else M['hullDark'], loc=(x, y, 0))
        for z in (1.29, 3.11):
            link(tcyl('HBoss', 0.045, 0.04, (x, y, z), 14), M['steel'], bevel=0.005)
        for z in (1.5, 2.9):
            link(tstrut('HTankStrut', polar(0.13, a, z), polar(0.2, a, z), 0.02, 6), M['truss'])
    # Radiator panels folded flat along the keel (deployed once the ark is finished).
    for s in (-1, 1):
        for k in range(3):
            link(tbox(f'HRad{s}{k}', (0.012, 0.36, 1.3), (s * (0.47 + k * 0.022), 0, 3.75 - 0.05)), M['radiator'])
        for z in (3.15, 3.7, 4.2 - 0.02):
            link(tbox('HRadClamp', (0.08, 0.40, 0.03), (s * 0.49, 0, z)), M['hullDark'])
        for z in (3.3, 3.6):
            link(tstrut('HRadArm', (s * 0.12, 0, z), (s * 0.46, 0, z), 0.018, 8), M['truss'])
    # Habitat drum inside its water wall (some armour still to be fitted), and the command section.
    link(tcyl('HHab', 0.425, 0.9, (0, 0, 4.25), 40), M['quilt'], bevel=0.02)
    plates('HHabP', 0.428, 3.83, 4.67, 12, 2, t=0.016, gap=0.02, sub=3, skip=((0, 2), (0, 5), (1, 7), (1, 8)) + tuple((k, i) for k in range(2) for i in (0, 3, 6, 9)))
    for i in range(4):
        a = (i * 3 + 0.5) / 12 * math.tau
        with fit(polar(0.434, a, 4.25), (math.cos(a), math.sin(a), 0), 2.2):
            window(F0, FY, 0.05, 0.06, M['window'] if i % 2 else M['warm'])
    link(tlathe('HCommand', [(0.29, 4.7), (0.29, 5.0), (0.2, 5.25), (0.1, 5.35), (0.0, 5.36)], 36, cap_bottom=True), M['hull'], smooth_angle=40)
    plates('HCmdP', 0.292, 4.72, 4.84, 12, 1, t=0.012, gap=0.016, sub=2)
    for i in range(12):
        a = i / 12 * math.tau
        with fit(polar(0.293, a, 4.92), (math.cos(a), math.sin(a), 0), 1.3):
            window(F0, FY, 0.07, 0.05, M['window'] if i % 3 else M['warm'])
    for i in range(4):
        a = i / 4 * math.tau + 0.4
        rcs(polar(0.3, a, 4.78), (math.cos(a), math.sin(a), 0), 4.0)
    link(tcyl('HDock', 0.085, 0.07, (0, 0, 5.37), 24), M['hullDark'], bevel=0.006)


# ── Asteroid mining: the ship, the boxes, the tugs, the refinery ──────────

def ore_box():
    # A 10 t box, about a unit across: a steel cage of cut rock with a beacon mast and small nozzles.
    link(tbox('BCore', (0.80, 0.80, 0.80), (0, 0, 0)), M['truss'], bevel=0.05)
    for x in (-1, 1):
        for y in (-1, 1):
            link(tstrut('BPost', (x * 0.44, y * 0.44, -0.44), (x * 0.44, y * 0.44, 0.44), 0.045, 6), M['orange'])
            link(tstrut('BPost', (x * 0.44, -0.44, y * 0.44), (x * 0.44, 0.44, y * 0.44), 0.045, 6), M['orange'])
            link(tstrut('BPost', (-0.44, x * 0.44, y * 0.44), (0.44, x * 0.44, y * 0.44), 0.045, 6), M['orange'])
            for z in (-1, 1):
                link(tbox('BCorner', (0.13, 0.13, 0.13), (x * 0.44, y * 0.44, z * 0.44)), M['hullDark'], bevel=0.02)
    for s in (-1, 1):
        for q in (-0.2, 0.2):
            link(tbox('BPanel', (0.02, 0.62, 0.30), (s * 0.41, 0, q)), M['hull'], bevel=0.008)
            link(tbox('BPanel', (0.62, 0.30, 0.02), (0, q, s * 0.41)), M['steel'], bevel=0.008)
    link(ycyl('BMast', 0.02, 0.34, (0.2, 0.60, 0.2), 8), M['steel'])
    link(ycyl('BBeacon', 0.07, 0.12, (0.2, 0.79, 0.2), 14), M['white'], bevel=0.01)
    link(sphere('BLamp', 0.055, T(0.2, 0.88, 0.2), 10, 6), M['red'])
    link(tbox('BCell', (0.34, 0.02, 0.34), (-0.16, 0.43, -0.12)), M['panel'])


def tug():
    # An unmanned tug: tank, four nozzles, a gripper in front and a dish that listens for beacons.
    link(tlathe('GTank', _capsule_profile(0.17, 0.62, 5), 24, loc=(0, 0, 0)), M['foil'])
    for z in (-0.16, 0.16):
        tring('GBand', 0.172, z, 0.03, 0.012, 24, M['orange'])
    link(tcyl('GRear', 0.13, 0.14, (0, 0, -0.33), 20), M['hullDark'], bevel=0.01)
    for k in range(4):
        a = k / 4 * math.tau + math.pi / 4
        x, y = 0.12 * math.cos(a), 0.12 * math.sin(a)
        link(tlathe('GBell', [(0.055, -0.52), (0.045, -0.47), (0.02, -0.40), (0.028, -0.38)], 14, loc=(x, y, 0), cap_bottom=False), M['engine'], smooth_angle=50)
        # Gripper fingers.
        link(tstrut('GArm', (x, y, 0.28), (x * 2.6, y * 2.6, 0.46), 0.016, 8), M['steel'])
        link(tstrut('GHand', (x * 2.6, y * 2.6, 0.46), (x * 2.2, y * 2.2, 0.62), 0.016, 8), M['orange'])
    link(tcyl('GFront', 0.12, 0.08, (0, 0, 0.32), 20), M['hull'], bevel=0.01)
    dish('GDish', 0.11, 0.035, (0, 0.27, 0.04), (0, 0, 0), M['white'], ribs=4)
    link(ycyl('GDishMast', 0.012, 0.09, (0, 0.21, 0.04), 8), M['truss'])
    for s in (-1, 1):
        wing(f'GWing{s}', s * 0.24, s * 0.66, 0.24, cells=2)


def miner():
    # The mining ship, about 4 long, lying along +Z with its legs down (-Y). No crew: no windows.
    # Aft: engine, reactor, shadow shield. The launch rail runs along the top, past the bow.
    prof = [(0.27, -2.42), (0.22, -2.33), (0.15, -2.22), (0.08, -2.12), (0.10, -2.05)]
    link(tlathe('XBell', prof + [(r - 0.01, z) for r, z in reversed(prof)], 32, cap_bottom=False, cap_top=False), M['engine'], smooth_angle=50)
    for r, z in prof[:3]:
        tring('XHoop', r, z + 0.01, 0.014, 0.012, 32, M['steel'])
    link(tcyl('XThrust', 0.17, 0.16, (0, 0, -1.98), 24), M['hullDark'], bevel=0.012)
    link(tcyl('XReactor', 0.22, 0.42, (0, 0, -1.68), 28), M['foil'], bevel=0.02)
    for z in (-1.84, -1.68, -1.52):
        tring('XReactorHoop', 0.22, z, 0.02, 0.012, 28, M['steel'])
    link(tlathe('XShield', [(0.0, -1.44), (0.30, -1.44), (0.36, -1.38), (0.36, -1.33), (0.0, -1.33)], 36), M['tungsten'], bevel=0.008)
    # Keel truss from the shield to the bow.
    c = [(0.16, 0.16), (-0.16, 0.16), (-0.16, -0.16), (0.16, -0.16)]
    for i, (x, y) in enumerate(c):
        xb, yb = c[(i + 1) % 4]
        link(tstrut('XKeel', (x, y, -1.34), (x, y, 1.5), 0.018, 6), M['truss'])
        for k in range(8):
            z = -1.3 + k * 0.4
            link(tstrut('XFrame', (x, y, z), (xb, yb, z), 0.011, 4), M['truss'])
            if k < 7:
                link(tstrut('XDiag', (x, y, z), (xb, yb, z + 0.4), 0.008, 4), M['truss'])
    # Radiators for the reactor, edge-on behind the shield's shadow.
    for s in (-1, 1):
        for k in range(3):
            x = s * (0.36 + k * 0.33)
            link(tbox('XRad', (0.31, 0.012, 0.86), (x, 0.04, -0.72)), M['radiator'])
            for q in range(4):
                link(tbox('XRadPipe', (0.31, 0.024, 0.012), (x, 0.04, -1.06 + q * 0.225)), M['aerogel'])
        for z in (-1.16, -0.28):
            link(tstrut('XRadHead', (s * 0.16, 0.04, z), (s * 1.18, 0.04, z), 0.02, 8), M['steel'])
        # Propellant tanks under the keel.
        link(tlathe('XTank', _capsule_profile(0.17, 1.0, 6), 28, loc=(s * 0.21, -0.30, -0.66)), M['quilt'])
        for z in (-0.94, -0.66, -0.38):
            tring('XTankBand', 0.17, z, 0.022, 0.008, 28, M['orange'] if z == -0.66 else M['hullDark'], loc=(s * 0.21, -0.30, 0))
    # Service body: electronics, power conditioning, robot bay with its door open.
    link(tbox('XBody', (0.62, 0.40, 0.66), (0, -0.02, 0.36)), M['hull'], bevel=0.03)
    for s in (-1, 1):
        for k in range(3):
            link(tbox('XBox', (0.05, 0.24, 0.15), (s * 0.33, 0.0, 0.14 + k * 0.2)), (M['hullDark'], M['white'], M['radiator'])[k], bevel=0.008)
    link(tbox('XBay', (0.34, 0.24, 0.02), (0, -0.05, 0.695)), M['black'])
    link(tbox('XBayDoor', (0.34, 0.02, 0.24), (0, -0.18, 0.80)), M['orange'], bevel=0.006)
    dish('XDish', 0.17, 0.05, (0.0, 0.62, 0.20), (0.0, 0, 0.0), M['white'], ribs=6)
    link(ycyl('XDishMast', 0.016, 0.34, (0, 0.40, 0.20), 8), M['truss'])
    # Boxes ready to go, racked either side of the bow.
    for s in (-1, 1):
        for k in range(3):
            z = 0.86 + k * 0.24
            link(tbox('XOre', (0.19, 0.19, 0.19), (s * 0.31, 0.0, z)), M['truss'], bevel=0.012)
            for u in (-1, 1):
                link(tbox('XOreRim', (0.205, 0.018, 0.205), (s * 0.31, u * 0.093, z)), M['orange'])
            link(sphere('XOreLamp', 0.012, T(s * 0.31, 0.12, z), 8, 5), M['red'])
        link(tbox('XRack', (0.24, 0.02, 0.76), (s * 0.31, -0.12, 1.10)), M['hullDark'], bevel=0.004)
    # Cutting arms with drum cutters.
    for s in (-1, 1):
        p = [(s * 0.30, -0.16, 0.60), (s * 0.74, 0.10, 0.92), (s * 0.80, -0.46, 1.42)]
        link(tbox('XArmBase', (0.12, 0.12, 0.12), p[0]), M['orange'], bevel=0.012)
        for i, r in enumerate((0.036, 0.028)):
            link(tstrut('XArm', p[i], p[i + 1], r, 12), M['hull'])
            link(sphere('XArmJ', r * 1.7, T(*p[i + 1]), 14, 8), M['hullDark'])
        link(xcyl('XDrum', 0.10, 0.16, p[2], 20), M['tungsten'], bevel=0.01)
        for k in range(12):
            a = k / 12 * math.tau
            link(tbox('XTooth', (0.03, 0.03, 0.03), (p[2][0] + (-0.05, 0, 0.05)[k % 3], p[2][1] + 0.105 * math.cos(a), p[2][2] + 0.105 * math.sin(a))), M['yellow'])
        link(tbox('XArmLamp', (0.04, 0.04, 0.04), (p[1][0], p[1][1] + 0.07, p[1][2] + 0.03)), M['warm'])
    # Legs, with a screw anchor through each foot.
    for s in (-1, 1):
        for z in (-0.95, 0.95):
            foot = (s * 0.86, -0.80, z * 1.25)
            link(tstrut('XLeg', (s * 0.16, -0.12, z), foot, 0.028, 8), M['hull'])
            link(tstrut('XLegB', (s * 0.16, -0.16, z * 0.62), foot, 0.016, 6), M['truss'])
            link(ycyl('XFoot', 0.12, 0.035, foot, 18), M['hullDark'], bevel=0.006)
            link(ycyl('XAnchor', 0.026, 0.20, (foot[0], foot[1] - 0.10, foot[2]), 10, r2=0.006), M['steel'])
            link(ycyl('XAnchorMotor', 0.045, 0.10, (foot[0], foot[1] + 0.07, foot[2]), 14), M['yellow'], bevel=0.006)
    # The rail: two bars in a truss, drive coils along it, longer than the ship.
    y0, z0, z1 = 0.30, -0.95, 3.0
    for s in (-1, 1):
        link(tbox('XRail', (0.03, 0.05, z1 - z0), (s * 0.12, y0, (z0 + z1) / 2)), M['steel'], bevel=0.004)
        link(tstrut('XRailChord', (s * 0.10, y0 - 0.14, z0 if s else z0), (s * 0.10, y0 - 0.14, z1), 0.012, 6), M['truss'])
    n = 14
    for k in range(n + 1):
        z = z0 + (z1 - z0) * k / n
        for s in (-1, 1):
            link(tbox('XCoil', (0.045, 0.13, 0.10), (s * 0.165, y0, z)), M['orange'] if k in (0, n) else M['hullDark'], bevel=0.008)
            link(tstrut('XRailPost', (s * 0.10, y0 - 0.14, z), (s * 0.12, y0 - 0.02, z), 0.009, 4), M['truss'])
            if k < n:
                link(tstrut('XRailDiag', (s * 0.10, y0 - 0.14, z), (s * 0.12, y0 - 0.02, z + (z1 - z0) / n), 0.007, 4), M['truss'])
        link(tstrut('XRailTie', (-0.10, y0 - 0.14, z), (0.10, y0 - 0.14, z), 0.009, 4), M['truss'])
    link(tstrut('XRailLine', (0.20, y0 - 0.05, z0), (0.20, y0 - 0.05, z1), 0.010, 6), M['blue'])
    # Stay from the bow to the free end.
    for s in (-1, 1):
        link(tstrut('XStay', (s * 0.16, -0.16, 1.5), (s * 0.10, y0 - 0.14, 2.7), 0.012, 6), M['truss'])
    link(sphere('XNavR', 0.022, T(-0.14, y0 + 0.05, z1 + 0.02), 10, 6), M['red'])
    link(sphere('XNavG', 0.022, T(0.14, y0 + 0.05, z1 + 0.02), 10, 6), M['navGreen'])


def sat_refinery():
    # Boxes come in at the front (+Z), through a crusher and a furnace drum; ingots leave at the side.
    link(tcyl('RDrum', 0.34, 1.10, (0, 0, -0.10), 36), M['hull'], bevel=0.02)
    plates('RDrumP', 0.343, -0.62, 0.42, 10, 3, t=0.012, gap=0.018, sub=3, skip=((0, 2), (1, 6), (2, 3)))
    for z in (-0.64, -0.29, 0.08, 0.44):
        tring('RBand', 0.346, z, 0.030, 0.020, 36, M['orange'] if z == 0.08 else M['hullDark'])
    link(tlathe('RFurnace', [(0.0, -1.28), (0.16, -1.26), (0.25, -1.16), (0.28, -1.0), (0.28, -0.66)], 36, cap_bottom=True), M['foil'], smooth_angle=50)
    for k in range(6):
        a = k / 6 * math.tau
        link(tstrut('RFurnacePipe', polar(0.30, a, -0.70), polar(0.26, a, -1.16), 0.016, 8), M['pipe'])
    link(tcyl('RTap', 0.07, 0.10, (0, 0, -1.32), 18), M['tungsten'], bevel=0.008)
    link(tcyl('RTapGlow', 0.045, 0.02, (0, 0, -1.375), 16), M['warm'])
    # The mouth: an open frame that takes a box at a time, with two arms.
    link(tcyl('RNeck', 0.24, 0.16, (0, 0, 0.55), 28), M['hullDark'], bevel=0.012)
    for x in (-1, 1):
        for y in (-1, 1):
            link(tstrut('RMouthL', (x * 0.20, y * 0.20, 0.62), (x * 0.26, y * 0.26, 1.24), 0.018, 6), M['truss'])
        link(tstrut('RMouthH', (x * 0.26, -0.26, 1.24), (x * 0.26, 0.26, 1.24), 0.016, 6), M['orange'])
        link(tstrut('RMouthV', (-0.26, x * 0.26, 1.24), (0.26, x * 0.26, 1.24), 0.016, 6), M['orange'])
        link(tbox('RMouthLamp', (0.05, 0.04, 0.04), (x * 0.22, 0.27, 1.22)), M['warm'])
        p = [(x * 0.24, -0.12, 0.60), (x * 0.60, -0.34, 0.92), (x * 0.30, -0.16, 1.40)]
        for i, r in enumerate((0.030, 0.022)):
            link(tstrut('RArm', p[i], p[i + 1], r, 12), M['hull'])
            link(sphere('RArmJ', r * 1.6, T(*p[i + 1]), 12, 8), M['hullDark'])
    with placed(matrix=Matrix.Translation(T(0, 0, 0.92))):
        link(tbox('RBoxIn', (0.24, 0.24, 0.24), (0, 0, 0)), M['truss'], bevel=0.015)
        for u in (-1, 1):
            link(tbox('RBoxRim', (0.26, 0.025, 0.26), (0, u * 0.12, 0)), M['orange'])
    # Tanks for the tugs and for water, ingot racks opposite.
    for k in range(2):
        z = -0.42 + k * 0.62
        link(sphere('RTank', 0.17, T(-0.55, 0, z), 26, 16), M['quilt'] if k else M['white'])
        link(tstrut('RTankLeg', (-0.33, 0, z), (-0.42, 0, z), 0.022, 8), M['steel'])
        link(tcyl('RTankBand', 0.174, 0.024, (-0.55, 0, z), 26), M['blue'] if k else M['orange'])
    link(tbox('RRack', (0.03, 0.44, 0.94), (0.40, 0, -0.10)), M['hullDark'], bevel=0.006)
    for k in range(4):
        for q in range(5):
            if (k, q) not in ((3, 4), (3, 3), (0, 4)):
                link(tbox('RIngot', (0.10, 0.07, 0.14), (0.47, -0.15 + k * 0.10, -0.44 + q * 0.17)), M['steel'], bevel=0.008)
    # A mast each way: solar wings on one axis, the furnace's radiators on the other.
    for s in (-1, 1):
        boom(f'RMast{s}', (s * 0.10, 0.34 * s, -0.10), (s * 0.10, 0.74 * s, -0.10), w=0.09, bays=3, r=0.008)
        for k in range(3):
            link(tbox('RRad', (0.012, 0.60, 0.30), (s * 0.10, s * 1.06, -0.44 + k * 0.34)), M['radiator'])
        for h in (0.75, 1.37):
            link(tstrut('RRadHead', (s * 0.10, s * h, -0.62), (s * 0.10, s * h, 0.42), 0.020, 8), M['steel'])
        x0 = s * (0.86 if s < 0 else 0.66)
        boom(f'RWingMast{s}', (s * 0.34, 0.0, -0.78), (x0, 0.0, -0.78), w=0.07, bays=4, r=0.007)
        wing(f'RWing{s}', x0 + s * 0.08, x0 + s * 1.70, 0.62, z=-0.78, cells=4)
    dish('RDish', 0.15, 0.05, (0.0, 0.62, 0.36), (0, 0, 0), M['white'], ribs=6)
    link(ycyl('RDishMast', 0.014, 0.26, (0, 0.46, 0.36), 8), M['truss'])
    nav_lights('R', 0.26, 0.28, 1.24)


# ── Recon penetrator ──────────────────────────────────────────────────────

def probe():
    # A hard-landing penetrator: tungsten nose cone, slim instrument body, and an afterbody
    # that flares and stays at the surface with its antenna while the body digs in.
    link(ylathe('PNose', [(0.0, 0.0), (0.016, 0.014), (0.03, 0.04), (0.046, 0.08), (0.06, 0.12), (0.072, 0.17), (0.08, 0.22), (0.085, 0.3)], 32), M['tungsten'], smooth_angle=50)
    for y, r in ((0.12, 0.060), (0.22, 0.080)):
        link(ylathe('PNoseRing', [(r, y - 0.003), (r + 0.003, y), (r, y + 0.004)], 32, cap_top=False, cap_bottom=False), M['steel'])
    link(ylathe('PBody', [(0.085, 0.3), (0.085, 0.38), (0.085, 0.46), (0.085, 0.56), (0.085, 0.66)], 32, cap_top=False, cap_bottom=False), M['hull'], smooth_angle=50)
    for y in (0.303, 0.40, 0.53, 0.60):
        link(ylathe('PJoint', [(0.085, y - 0.004), (0.0885, y - 0.003), (0.0885, y + 0.003), (0.085, y + 0.004)], 32, cap_top=False, cap_bottom=False), M['hullDark'])
        for i in range(12):
            a = i / 12 * math.tau
            link(tbox('PBolt', (0.003, 0.005, 0.005), (0.0885 * math.cos(a), y, 0.0885 * math.sin(a))), M['steel'])
    link(ylathe('PBand', [(0.0865, 0.44), (0.0865, 0.47)], 32, cap_top=False, cap_bottom=False), M['orange'])
    # Sampling ports, a sensor window and an access panel around the instrument body.
    for i in range(6):
        a = i / 6 * math.tau + 0.2
        d = Vector((math.cos(a), 0, math.sin(a)))
        n = cyl('PPort', 0.011, 0.008, 12)
        n.matrix_basis = Matrix.Translation(T(*(d * 0.0855 + Vector((0, 0.35, 0))))) @ Vector(T(*d)).to_track_quat('Z', 'Y').to_matrix().to_4x4()
        link(n, M['black'] if i % 2 else M['steel'], bevel=0.0015)
        o = tbox('PPanel', (0.005, 0.045, 0.042), (0, 0, 0))
        o.matrix_basis = Matrix.Translation(T(*(d * 0.0845 + Vector((0, 0.495 if i % 2 else 0.565, 0))))) @ Matrix.Rotation(-a, 4, 'Z')
        link(o, M['white'] if i % 2 else M['hullDark'], bevel=0.0015)
    link(ylathe('PBand2', [(0.088, 0.62), (0.088, 0.66)], 32, cap_top=False, cap_bottom=False), M['seam'])
    link(ylathe('PAft', [(0.085, 0.66), (0.1, 0.7), (0.13, 0.77), (0.16, 0.84), (0.16, 0.9), (0.1, 0.92), (0.0, 0.93)], 36), M['foil'], smooth_angle=40)
    for y in (0.842, 0.898):
        link(ylathe('PAftHoop', [(0.16, y - 0.005), (0.166, y - 0.005), (0.166, y + 0.005), (0.16, y + 0.005)], 36, cap_top=False, cap_bottom=False), M['hullDark'])
    for i in range(4):
        a = i / 4 * math.tau
        for (sx, sy, sz, y, q, m) in ((0.12, 0.17, 0.010, 0.655, 0.155, M['hull']), (0.03, 0.22, 0.016, 0.66, 0.105, M['hullDark']), (0.012, 0.17, 0.014, 0.655, 0.218, M['orange'])):
            fin = tbox(f'PFin{i}', (sx, sy, sz), (math.cos(a) * q, y, math.sin(a) * q))
            fin.rotation_euler = (0, 0, -a)
            link(fin, m, bevel=0.003)
        b = a + math.pi / 4
        link(ycyl('PRetro', 0.018, 0.05, (0.115 * math.cos(b), 0.945, 0.115 * math.sin(b)), 14, r2=0.026), M['engine'])
        link(tbox('PCell', (0.05, 0.004, 0.05), (0.055 * math.cos(b), 0.929, 0.055 * math.sin(b))), M['panel'])
    link(ycyl('PAntBase', 0.022, 0.03, (0, 0.94, 0), 14, r2=0.012), M['hullDark'], bevel=0.003)
    link(tstrut('PAnt', (0, 0.95, 0), (0, 1.12, 0), 0.006, 8), M['hull'])
    for k in range(3):
        link(ycyl('PAntRing', 0.014, 0.004, (0, 0.99 + k * 0.035, 0), 12), M['steel'])
    link(sphere('PAntTip', 0.014, T(0, 1.13, 0), 12, 8), M['red'])


SATS = {
    'relay': sat_relay,
    'weathersat': sat_weathersat,
    'powersat': sat_powersat,
    'mirror': sat_mirror,
    'telescope': sat_telescope,
    'shipyard': sat_shipyard,
    'refinery': sat_refinery,
}


def main():
    reset()
    configure(**dict(ark.CONFIG, tile=0.25, ao=0.10, wire=0.0062))
    make_materials()
    objs = {}
    for name, fn in SATS.items():
        start = len(PARTS)
        big = name in ('shipyard', 'mirror', 'refinery')
        configure(tile=0.6 if big else 0.25, ao=0.25 if big else 0.10, wire=0.013 if name == 'shipyard' else 0.0062)
        fn()
        objs[name] = join(PARTS[start:], f'Sat_{name}')
    configure(tile=0.6, ao=0.25, wire=0.013)
    start = len(PARTS)
    yard_hull()
    objs['hull'] = join(PARTS[start:], 'Sat_shipyard_hull')
    configure(tile=0.22, ao=0.08, wire=0.004)
    start = len(PARTS)
    probe()
    objs['probe'] = join(PARTS[start:], 'Probe')
    for key, name, fn, tile in (('miner', 'Miner', miner, 0.35), ('orebox', 'OreBox', ore_box, 0.6), ('tug', 'Tug', tug, 0.25)):
        configure(tile=tile, ao=0.12, wire=0.007)
        start = len(PARTS)
        fn()
        objs[key] = join(PARTS[start:], name)
    export_glb(list(objs.values()), 'orbital.glb')
    if not DO_RENDER:
        return
    setup_render()
    bpy.data.objects['Ground'].hide_render = True
    for o in objs.values():
        o.location = (0, 0, -100)
    # One frame per model, from slightly above, ahead and to the side; then a contact sheet.
    views = {
        'relay': ((1.5, -1.9, 0.9), (0, 0, -0.1), 40),
        'weathersat': ((1.2, -2.0, 0.6), (-0.3, 0, 0.0), 40),
        'powersat': ((1.9, -2.2, 1.5), (0, 0, 0.0), 40),
        'mirror': ((2.6, -3.6, 2.4), (0, 0, 0.2), 40),
        'telescope': ((1.5, -2.0, 1.1), (0, 0, 0.12), 40),
        'shipyard': ((7.0, -5.0, 4.0), (0.3, 0, 0.0), 40),
        'refinery': ((3.4, -3.6, 2.2), (0, 0, 0), 45),
        'miner': ((3.6, -4.6, 2.0), (0, -0.3, 0), 45),
        'orebox': ((1.9, -2.4, 1.5), (0, 0, 0.1), 45),
        'tug': ((1.4, -1.8, 1.0), (0, 0, 0), 45),
        'probe': ((1.4, -2.2, 1.0), (0, 0, 0.55), 50),
    }
    for k, (loc, target, lens) in views.items():
        objs[k].location = (0, 0, 0)
        if k == 'shipyard':
            objs['hull'].location = T(0, 0, -2.7)
        camera(loc, target, lens)
        render(f'orbital_{k}', res=(1000, 750))
        objs[k].location = (0, 0, -100)
        objs['hull'].location = (0, 0, -100)


if __name__ == '__main__':
    main()
