"""
Orbital Dawn: satellites, the orbital shipyard and the recon penetrator probe.

Run headless (from the repo root):

    "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --factory-startup --python tools/blender/orbital.py

Outputs:
    src/models/orbital.glb   root meshes:
                               Sat_relay       communications relay
                               Sat_weathersat  weather satellite (high orbit)
                               Sat_powersat    microwave power-beaming satellite
                               Sat_mirror      orbital reflector (thin-film mirror)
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
import ark  # noqa: E402
from ark import M, T, tcyl, tlathe, tbox, tstrut, polar  # noqa: E402

ALONG_X = (0, math.pi / 2, 0)   # Blender rotation that lays a Z-axis primitive along three.js X
UPRIGHT = (0, 0, 0)             # Blender Z is three.js Y


def make_materials():
    ark.make_materials()
    M['film'] = mat('MirrorFilm', srgb(0xeef3f8), metal=0.55, rough=0.18)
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


def dish(name, r, depth, loc, rot, m, rim=True):
    """Thin paraboloid dish (opening toward its local +Z), placed and turned in Blender axes."""
    prof = [(r * k / 8, depth * (k / 8) ** 2) for k in range(9)]
    o = lathe(name, prof, 28, cap_top=False, cap_bottom=False)
    o.modifiers.new('Solidify', 'SOLIDIFY').thickness = r * 0.03
    o.location = T(*loc)
    o.rotation_euler = rot
    link(o, m, smooth_angle=60)
    if rim:
        rr = lathe(name + 'Rim', [(r, depth - r * 0.02), (r * 1.03, depth - r * 0.02), (r * 1.03, depth + r * 0.02), (r, depth + r * 0.02)], 28)
        rr.location = o.location
        rr.rotation_euler = rot
        link(rr, M['hull'])
    return o


def wing(prefix, x0, x1, width, z=0.0, y=0.0, cells=3, axis_x=True):
    """Solar wing from x0 to x1 (three.js X), panels with white frames and gaps."""
    span = x1 - x0
    step = span / cells
    for k in range(cells):
        cx = x0 + step * (k + 0.5)
        link(tbox(f'{prefix}Cell{k}', (abs(step) - 0.012, 0.006, width), (cx, y, z)), M['panel'])
        link(tbox(f'{prefix}Frame{k}', (abs(step) - 0.004, 0.004, width + 0.012), (cx, y - 0.002, z)), M['radiator'])
        for j in range(1, 4):
            link(tbox(f'{prefix}Line{k}{j}', (abs(step) - 0.014, 0.0075, 0.003), (cx, y, z - width / 2 + width * j / 4)), M['seam'])
    link(tstrut(f'{prefix}Yoke', (x0 - math.copysign(0.06, span), y, z), (x0, y, z), 0.008), M['truss'])
    link(tstrut(f'{prefix}YokeA', (x0, y, z - width * 0.35), (x0, y, z + width * 0.35), 0.006), M['truss'])


def bus(prefix, sx, sy, sz, loc=(0, 0, 0)):
    """Satellite bus: foil-wrapped box with white radiator faces fore and aft, and seams."""
    x, y, z = loc
    link(tbox(f'{prefix}Bus', (sx, sy, sz), loc), M['foil'], bevel=0.008)
    for s in (-1, 1):
        link(tbox(f'{prefix}Rad{s}', (sx * 0.86, sy * 0.86, 0.006), (x, y, z + s * (sz / 2 + 0.002))), M['radiator'])
        for k in range(1, 5):
            link(tbox(f'{prefix}RadLine{s}{k}', (sx * 0.86, 0.003, 0.008), (x, y - sy * 0.43 + sy * 0.86 * k / 5, z + s * (sz / 2 + 0.002))), M['seam'])
    link(tbox(f'{prefix}DeckTop', (sx + 0.01, 0.012, sz + 0.01), (x, y + sy / 2, z)), M['hullDark'])
    link(tbox(f'{prefix}DeckBot', (sx + 0.01, 0.012, sz + 0.01), (x, y - sy / 2, z)), M['hullDark'])


def thrusters(prefix, sx, sy, sz, loc=(0, 0, 0)):
    x, y, z = loc
    for i, (cx, cz) in enumerate([(-1, -1), (1, -1), (1, 1), (-1, 1)]):
        link(tcyl(f'{prefix}Rcs{i}', 0.008, 0.02, (x + cx * sx / 2, y + sy / 2 - 0.02, z + cz * (sz / 2 + 0.01)), 8, r2=0.012), M['engine'])


def star_trackers(prefix, loc):
    x, y, z = loc
    for i, dx in enumerate((-0.04, 0.04)):
        o = ycyl(f'{prefix}Star{i}', 0.014, 0.05, (x + dx, y + 0.025, z), 10, r2=0.02)
        link(o, M['black'])


def nav_lights(prefix, half_span, y=0.0, z=0.0):
    link(sphere(f'{prefix}NavR', 0.01, T(-half_span, y, z), 8, 5), M['red'])
    link(sphere(f'{prefix}NavG', 0.01, T(half_span, y, z), 8, 5), M['navGreen'])


# ── Satellites ────────────────────────────────────────────────────────────

def sat_relay():
    bus('R', 0.3, 0.3, 0.34)
    thrusters('R', 0.3, 0.3, 0.34)
    star_trackers('R', (0.06, 0.15, -0.08))
    # Two solar wings on rotating yokes along the orbit normal.
    for s in (-1, 1):
        wing(f'RW{s}', s * 0.21, s * 0.82, 0.24, cells=4)
    # Big deployable mesh reflector toward the ground on a folding boom, feed horn at its focus.
    link(tstrut('RBoom', (0, -0.15, 0.08), (0, -0.28, 0.12), 0.012), M['truss'])
    link(tstrut('RBoom2', (0, -0.28, 0.12), (0, -0.33, 0.06), 0.01), M['truss'])
    dish('RDish', 0.32, 0.09, (0, -0.33, 0.06), (math.pi, 0, 0), M['mesh'])
    for i in range(12):
        a = i / 12 * math.tau
        link(tstrut(f'RRib{i}', (0, -0.33, 0.06), (0.32 * math.cos(a), -0.33 - 0.09 + 0.0, 0.06 + 0.32 * math.sin(a)), 0.004, 4), M['truss'])
    for i in range(3):
        a = i / 3 * math.tau + 0.4
        link(tstrut(f'RFeedLeg{i}', (0.25 * math.cos(a), -0.4, 0.06 + 0.25 * math.sin(a)), (0, -0.58, 0.06), 0.004, 4), M['truss'])
    link(ycyl('RFeed', 0.02, 0.05, (0, -0.59, 0.06), 10, r2=0.032), M['hull'])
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
    link(tbox('WScan', (0.2, 0.1, 0.18), (0.0, -0.25, 0.0)), M['radiator'], bevel=0.006)
    tube = ycyl('WTube', 0.075, 0.18, (0.0, -0.36, 0.0), 20)
    link(tube, M['hull'])
    link(ylathe('WBaffle', [(0.075, -0.45), (0.082, -0.45), (0.082, -0.47), (0.06, -0.47), (0.06, -0.45)], 20), M['black'])
    link(ycyl('WLens', 0.062, 0.006, (0.0, -0.447, 0.0), 20), M['lens'])
    # Sounder and the lightning mapper.
    link(tbox('WSounder', (0.11, 0.12, 0.12), (0.12, -0.24, -0.1)), M['radiator'], bevel=0.005)
    link(ycyl('WSounderEye', 0.03, 0.03, (0.12, -0.31, -0.1), 14), M['black'])
    link(ycyl('WMapper', 0.035, 0.08, (-0.11, -0.24, 0.09), 14), M['hull'])
    link(ycyl('WMapperEye', 0.028, 0.008, (-0.11, -0.285, 0.09), 14), M['lens'])
    # Single long solar wing.
    wing('WW', -0.22, -1.0, 0.26, y=0.04, cells=5)
    # Solar-pressure trim sail on a boom, and a magnetometer boom.
    link(tstrut('WSailBoom', (0.16, 0.08, 0.0), (0.62, 0.12, 0.0), 0.006), M['truss'])
    sail = tbox('WSail', (0.18, 0.004, 0.24), (0.68, 0.12, 0.0))
    link(sail, M['foil'])
    link(tstrut('WMagBoom', (0.0, 0.2, -0.15), (0.0, 0.62, -0.42), 0.004, 5), M['truss'])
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
            link(tbox(f'PTile{i}{j}', (step - 0.012, 0.012, step - 0.012), (x, -0.12, z)), M['tile'])
    for s in (-1, 1):
        link(tbox(f'PRimX{s}', (size + 0.06, 0.03, 0.02), (0, -0.11, s * (size / 2 + 0.02))), M['foil'])
        link(tbox(f'PRimZ{s}', (0.02, 0.03, size + 0.06), (s * (size / 2 + 0.02), -0.11, 0)), M['foil'])
    # Struts from the bus to the array.
    for i, (cx, cz) in enumerate([(-1, -1), (1, -1), (1, 1), (-1, 1)]):
        link(tstrut(f'PStrut{i}', (cx * 0.15, -0.06, cz * 0.15), (cx * 0.42, -0.085, cz * 0.42), 0.008), M['truss'])
    # Receiving rectenna on a short mast, facing up toward the ark.
    link(tstrut('PRxMast', (0, 0.18, 0), (0, 0.3, 0), 0.016), M['truss'])
    link(ycyl('PRx', 0.26, 0.012, (0, 0.31, 0), 32), M['hullDark'])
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
            link(tbox(f'PRad{s}{k}', (0.22, 0.24, 0.006), (x, 0.08, 0.0)), M['radiator'])
            link(tbox(f'PRadPipe{s}{k}', (0.22, 0.008, 0.012), (x, -0.04, 0.0)), M['seam'])
    # Housekeeping solar wings fore and aft.
    for s in (-1, 1):
        link(tstrut(f'PSWBoom{s}', (0, 0.12, s * 0.17), (0, 0.12, s * 0.28), 0.008), M['truss'])
        for k in range(2):
            z = s * (0.36 + k * 0.17)
            link(tbox(f'PSW{s}{k}', (0.5, 0.006, 0.15), (0, 0.12, z)), M['panel'])
            link(tbox(f'PSWF{s}{k}', (0.512, 0.004, 0.162), (0, 0.118, z)), M['radiator'])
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
        cols = 4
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
        o.modifiers.new('Solidify', 'SOLIDIFY').thickness = 0.004
        link(o, M['film'], smooth_angle=60)
    for g in range(gores):
        a = g / gores * math.tau
        pts = [(0.1 + (R - 0.1) * k / 6) for k in range(7)]
        for k in range(6):
            r0, r1 = pts[k], pts[k + 1]
            link(tstrut(f'MBoom{g}{k}', (r0 * math.cos(a), 0.3 + sag * (r0 / R) ** 2 - 0.006, r0 * math.sin(a)),
                        (r1 * math.cos(a), 0.3 + sag * (r1 / R) ** 2 - 0.006, r1 * math.sin(a)), 0.01, 4), M['truss'])
    rim = lathe('MRim', [(R - 0.01, -0.01), (R + 0.01, -0.01), (R + 0.01, 0.01), (R - 0.01, 0.01)], 64)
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
        # Node blocks at the corners.
        for i, (x, y) in enumerate(corners):
            link(tbox(f'YNode{k}{i}', (0.09, 0.09, 0.09), (x, y, z)), M['hullDark'], bevel=0.01)
    # Floodlights on every other frame, pointing in.
    for k in range(0, bays + 1, 2):
        z = -L / 2 + L * k / bays
        for i, (x, y) in enumerate(corners):
            link(tbox(f'YFlood{k}{i}', (0.06, 0.06, 0.04), (x * 0.9, y * 0.9, z + 0.06)), M['warm'])
    # Two pressurised work pods outside the cradle, joined by a tunnel to a node.
    link(tcyl('YNodeHab', 0.26, 0.7, (1.15, 0, 0), 20), M['hull'], bevel=0.01)
    for s in (-1, 1):
        z = s * 1.6
        link(tcyl(f'YPod{s}', 0.34, 1.6, (1.15, 0, z), 24), M['hull'], bevel=0.01)
        cap = tlathe(f'YPodCap{s}', [(0.34, 0), (0.3, 0.12), (0.16, 0.2), (0.0, 0.22)], 24, loc=(1.15, 0, z + s * 0.8))
        if s < 0:
            cap.rotation_euler = (-math.pi / 2, 0, 0)
        link(cap, M['hull'])
        for k in range(5):
            link(tbox(f'YPodWin{s}{k}', (0.02, 0.06, 0.1), (1.15 + 0.34, 0.06, z - 0.6 + k * 0.3)), M['window'])
        for k in range(3):
            link(tlathe(f'YPodBand{s}{k}', [(0.345, -0.02), (0.355, -0.02), (0.355, 0.02), (0.345, 0.02)], 24, loc=(1.15, 0, z - 0.5 + k * 0.5)), M['seam'])
    link(tstrut('YTunnel', (0.7, 0, 0), (0.92, 0, 0), 0.1, 12), M['hull'])
    # Docking port and solar wings on the far side; radiators on top.
    link(tcyl('YDock', 0.12, 0.2, (1.15, 0, 0.45), 16), M['hullDark'])
    for s in (-1, 1):
        z = -2.6
        link(tstrut(f'YWingBoom{s}', (s * 0.7, 0, z), (s * 1.05, 0, z), 0.03), M['truss'])
        for k in range(4):
            x = s * (1.18 + k * 0.42)
            link(tbox(f'YWing{s}{k}', (0.4, 0.012, 0.8), (x, 0, z)), M['panel'])
            link(tbox(f'YWingF{s}{k}', (0.41, 0.008, 0.81), (x, -0.004, z)), M['radiator'])
    for k in range(3):
        z = 1.0 + k * 0.6
        link(tstrut(f'YRadMast{k}', (0, 0.7, z), (0, 0.95, z), 0.02), M['truss'])
        link(tbox(f'YRad{k}', (0.9, 0.5, 0.01), (0, 1.2, z)), M['radiator'])
    # Two robot arms riding the top longerons.
    for s in (-1, 1):
        x, z = s * 0.7, s * 1.2
        link(tbox(f'YArmBase{s}', (0.12, 0.08, 0.16), (x, 0.76, z)), M['decal'], bevel=0.01)
        link(tstrut(f'YArmA{s}', (x, 0.8, z), (x * 0.7, 1.25, z + 0.25), 0.03), M['hull'])
        link(sphere(f'YArmJ{s}', 0.045, T(x * 0.7, 1.25, z + 0.25), 10, 6), M['hullDark'])
        link(tstrut(f'YArmB{s}', (x * 0.7, 1.25, z + 0.25), (x * 0.2, 0.9, z + 0.6), 0.025), M['hull'])
        link(tbox(f'YArmHand{s}', (0.06, 0.06, 0.08), (x * 0.2, 0.88, z + 0.62)), M['decal'])
    # Station lights at the ends.
    for i, (x, y) in enumerate(corners):
        link(sphere(f'YNav{i}', 0.04, T(x, y, L / 2 + 0.04), 8, 5), M['red'] if x < 0 else M['navGreen'])


def yard_hull():
    # The next ark as it takes shape in the cradle, aft end at z = 0, nose at z = 5.4:
    # engine, reactor behind its shadow shield, hydrogen tanks round the keel, the
    # water-walled habitat drum and the command section. Revealed aft to nose in code.
    link(tlathe('HEngine', [(0.34, 0.0), (0.22, 0.2), (0.1, 0.42), (0.12, 0.5)], 24, cap_bottom=False), M['engine'], smooth_angle=50)
    link(tcyl('HThrust', 0.2, 0.2, (0, 0, 0.6), 16), M['hullDark'])
    link(tcyl('HReactor', 0.26, 0.4, (0, 0, 0.9), 20), M['foil'])
    link(tlathe('HShield', [(0.0, 1.1), (0.34, 1.1), (0.38, 1.2), (0.0, 1.2)], 24), M['hullDark'])
    # Keel truss runs the whole length.
    for i, (x, y) in enumerate([(0.12, 0.12), (-0.12, 0.12), (-0.12, -0.12), (0.12, -0.12)]):
        link(tstrut(f'HKeel{i}', (x, y, 0.5), (x, y, 5.2), 0.016, 6), M['truss'])
    for k in range(12):
        z = 0.6 + k * 0.4
        link(tbox(f'HKeelFrame{k}', (0.26, 0.26, 0.02), (0, 0, z)), M['truss'])
    # Four hydrogen tanks around the keel.
    for i in range(4):
        a = i / 4 * math.tau + math.pi / 4
        x, y = 0.3 * math.cos(a), 0.3 * math.sin(a)
        link(tcyl(f'HTank{i}', 0.17, 1.6, (x, y, 2.2), 20), M['tank'], bevel=0.01)
        for e, z in ((0, 1.4), (1, 3.0)):
            cap = tlathe(f'HTankCap{i}{e}', [(0.17, 0), (0.14, 0.07), (0.0, 0.1)], 20, loc=(x, y, z))
            if e == 0:
                cap.rotation_euler = (-math.pi / 2, 0, 0)
            link(cap, M['tank'])
        for k in range(3):
            link(tlathe(f'HTankBand{i}{k}', [(0.173, -0.015), (0.176, -0.015), (0.176, 0.015), (0.173, 0.015)], 20, loc=(x, y, 1.6 + k * 0.6)), M['decal'] if k == 1 else M['seam'])
    # Radiator panels folded flat along the keel (deployed once the ark is finished).
    for s in (-1, 1):
        link(tbox(f'HRad{s}', (0.02, 0.36, 1.3), (s * 0.5, 0, 3.75)), M['radiator'])
    # Habitat drum inside its water wall, and the command section.
    link(tcyl('HHab', 0.44, 0.9, (0, 0, 4.25), 28), M['hull'], bevel=0.01)
    for k in range(3):
        link(tlathe(f'HHabBand{k}', [(0.445, -0.02), (0.452, -0.02), (0.452, 0.02), (0.445, 0.02)], 28, loc=(0, 0, 3.9 + k * 0.35)), M['seam'])
    for i in range(10):
        a = i / 10 * math.tau
        link(tbox(f'HHabWin{i}', (0.06, 0.04, 0.12), (0.445 * math.cos(a), 0.445 * math.sin(a), 4.25)), M['window'])
    link(tlathe('HCommand', [(0.3, 4.7), (0.3, 5.0), (0.2, 5.25), (0.1, 5.35), (0.0, 5.36)], 24, cap_bottom=True), M['hull'], smooth_angle=40)
    link(tcyl('HDock', 0.08, 0.06, (0, 0, 5.38), 16), M['hullDark'])


# ── Recon penetrator ──────────────────────────────────────────────────────

def probe():
    # A hard-landing penetrator: tungsten nose cone, slim instrument body, and an afterbody
    # that flares and stays at the surface with its antenna while the body digs in.
    body = [(0.0, 0.0), (0.03, 0.04), (0.06, 0.12), (0.08, 0.22), (0.085, 0.3)]
    link(ylathe('PNose', body, 20), M['tungsten'], smooth_angle=50)
    link(ylathe('PBody', [(0.085, 0.3), (0.085, 0.66)], 20, cap_top=False, cap_bottom=False), M['hull'], smooth_angle=50)
    link(ylathe('PBand', [(0.088, 0.44), (0.088, 0.47)], 20, cap_top=False, cap_bottom=False), M['decal'])
    link(ylathe('PBand2', [(0.088, 0.62), (0.088, 0.66)], 20, cap_top=False, cap_bottom=False), M['seam'])
    link(ylathe('PAft', [(0.085, 0.66), (0.1, 0.7), (0.16, 0.84), (0.16, 0.9), (0.1, 0.92), (0.0, 0.93)], 24), M['foil'], smooth_angle=40)
    for i in range(4):
        a = i / 4 * math.tau
        fin = tbox(f'PFin{i}', (0.13, 0.22, 0.01), (math.cos(a) * 0.16, 0.66, math.sin(a) * 0.16))
        fin.rotation_euler = (0, 0, -a)
        link(fin, M['hullDark'], bevel=0.003)
    link(tstrut('PAnt', (0, 0.92, 0), (0, 1.12, 0), 0.008, 6), M['hull'])
    link(sphere('PAntTip', 0.014, T(0, 1.13, 0), 8, 5), M['red'])


SATS = {
    'relay': sat_relay,
    'weathersat': sat_weathersat,
    'powersat': sat_powersat,
    'mirror': sat_mirror,
    'shipyard': sat_shipyard,
}


def main():
    reset()
    make_materials()
    objs = {}
    for name, fn in SATS.items():
        start = len(PARTS)
        fn()
        objs[name] = join(PARTS[start:], f'Sat_{name}')
    start = len(PARTS)
    yard_hull()
    objs['hull'] = join(PARTS[start:], 'Sat_shipyard_hull')
    start = len(PARTS)
    probe()
    objs['probe'] = join(PARTS[start:], 'Probe')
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
        'shipyard': ((7.0, -5.0, 4.0), (0.3, 0, 0.0), 40),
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
