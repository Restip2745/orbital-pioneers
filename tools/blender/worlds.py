"""
Orbital Dawn: buildings that only some worlds have, built from code.

Run headless (from the repo root):

    "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --factory-startup --python tools/blender/worlds.py

Outputs:
    src/models/worlds.glb   root meshes:
                              I_<def>        ice-shell world (Talis c): berm, thermal, borehole, seawater, pad, sabatier
                              T_<def>        methane-sea world (Seran d): hydro, wind, floater, seabuoy
                              T_wind_rotor   its rotor, hub at the origin, turning about three.js Z
                              B_wind         wind turbine on rocky worlds with air (Lowen e, Graven f)
                              B_wind_rotor   its rotor, hub at the origin, turning about three.js Z
                              B_geothermal   geothermal plant (Graven f)
    docs/models/worlds_sheet.png preview render

Same contract and material set as tools/blender/buildings.py: one unit is about
60 m, footprint inside -0.5..0.5, base at y = 0, front toward the viewer
(Blender -Y, glTF +Z). The steam plumes and turning rotors are animated in code.
"""

import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from common import *  # noqa: E402,F403
import buildings as B  # noqa: E402
from kit import *  # noqa: E402,F403
from kit import M, R  # noqa: E402
from buildings import out_at  # noqa: E402


def make_materials():
    B.make_materials()
    M['ice'] = mat('IceBlock', srgb(0xdfeaf2), metal=0.0, rough=0.45)
    M['iceDark'] = mat('IceBlockDark', srgb(0xa9bccb), metal=0.0, rough=0.55)
    M['brine'] = mat('Brine', srgb(0x45677d), metal=0.2, rough=0.12)
    M['salt'] = mat('SaltCrust', srgb(0xd8cfc0), rough=0.95)
    M['saltStain'] = mat('SaltStain', srgb(0xb08a6a), rough=0.95)
    M['pipe'] = mat('WarmPipe', srgb(0xd87a3a), metal=0.4, rough=0.5)
    M['aerogel'] = mat('Aerogel', srgb(0xc8d4e0), rough=0.9)
    M['tholin'] = mat('Tholin', srgb(0x6a4a2a), rough=0.95)
    M['methane'] = mat('LiquidMethane', srgb(0x1a140f), metal=0.3, rough=0.06)
    M['float'] = mat('FloatOrange', srgb(0xd8862a), metal=0.2, rough=0.6)
    M['grating'] = mat('Grating', srgb(0x5a5f66), metal=0.6, rough=0.6)
    M['blade'] = mat('Blade', srgb(0xeeeae2), metal=0.05, rough=0.45)
    M['steel'] = mat('Steel', srgb(0xa8adb3), metal=0.8, rough=0.35)
    M['iceSnow'] = mat('IceSnow', srgb(0xeaf1f6), rough=0.8)


def ring_of(prefix, n, r, fn):
    for i in range(n):
        a = i / n * math.tau
        fn(f'{prefix}{i}', a, r * math.cos(a), r * math.sin(a))


def turned(o, rz):
    o.rotation_euler = (o.rotation_euler[0], o.rotation_euler[1], rz)
    return o


# ── Ice-shell world ───────────────────────────────────────────────────────

def i_berm():
    # Sunken habitat under a vault of sintered ice bricks laid in courses; only the airlock shows.
    courses = 7
    for c in range(courses):
        t = c / courses
        z = 0.05 * c
        rx, ry = 0.46 * math.cos(t * 1.3), 0.37 * math.cos(t * 1.3)
        n = max(8, int(26 * math.cos(t * 1.3)))
        for i in range(n):
            a = (i + 0.5 * (c % 2)) / n * math.tau
            x, y = rx * math.cos(a), ry * math.sin(a)
            if y < -0.2 and abs(x) < 0.1 and c < 4:
                continue  # airlock opening
            w = math.tau * math.hypot(rx * math.sin(a), ry * math.cos(a)) / n
            o = box(f'Brick{c}_{i}', (w * 0.97, 0.075 + 0.012 * R.random(), 0.048), (x, y, z + 0.024))
            o.rotation_euler = (-0.18 * c / courses * 0, 0, math.atan2(ry * math.cos(a), -rx * math.sin(a)) + (R.random() - 0.5) * 0.05)
            link(o, M['ice'] if (i * 7 + c * 3) % 4 else M['iceDark'], bevel=0.007)
    o = dome('Cap', 0.2, 0, 0, 0.30, m=M['ice'], squash=0.42, seg=24)
    mound('Drift', 1.0, 0.86, 0.075, m=M['iceSnow'], rough=0.08, seg=40, rings=4)
    # Airlock tunnel, door and lights.
    hcyl('Lock', 0.068, 0.2, y=-0.375, z=0.078, axis='Y', m=M['white'], sides=24)
    for y in (-0.30, -0.38, -0.466):
        hcyl('LockRing', 0.074, 0.010, y=y, z=0.078, axis='Y', m=M['grey'], sides=24)
    door((0, -0.4755, 0.036), (0, -1, 0), 0.054, 0.078)
    blk('Apron', 0.15, 0.05, 0.034, y=-0.475, m=M['grating'])
    for s in (-1, 1):
        post('Marker', (s * 0.11, -0.47, 0), (s * 0.11, -0.47, 0.13), 0.004, M['decal'], 6)
        lamp_box('MarkerL', s * 0.11, -0.47, 0.135, M['warm'], 0.012)
    # Skylights, vents and an aerial through the vault; a radiator pair on legs.
    for x, y in ((0.13, 0.05), (-0.13, 0.05)):
        vcyl('Sky', 0.034, 0.05, x, y, 0.33, 16, m=M['white'], bevel=0.003)
        link(lathe('SkyLens', [(0.030, 0), (0.022, 0.010), (0.001, 0.014)], 16), M['cool']).location = (x, y, 0.38)
    vent(0.0, 0.13, 0.33, 0.07, 0.011)
    vent(0.05, 0.13, 0.33, 0.05, 0.009)
    post('Aerial', (-0.04, 0.12, 0.33), (-0.04, 0.12, 0.62), 0.0036, M['truss'], 5)
    beacon(-0.04, 0.12, 0.62, 0.010)
    for k in range(2):
        blk('Rad', 0.010, 0.13, 0.13, x=0.475, y=0.12 + k * 0.145, z=0.05, m=M['radiator'])
        post('RadLeg', (0.475, 0.12 + k * 0.145, 0), (0.475, 0.12 + k * 0.145, 0.05), 0.005)
    pipe([(0.475, 0.19, 0.06), (0.42, 0.19, 0.06), (0.36, 0.17, 0.1)], 0.007, M['pipe'])


def i_thermal():
    # Heat-pipe well: an insulated riser from the warm ocean, a Stirling plant, radiators to the cold sky.
    link(lathe('Ice', [(0.0, 0.0), (0.49, 0.0), (0.47, 0.012), (0.0, 0.014)], 32), M['iceDark'])
    vcyl('Wellhead', 0.12, 0.045, z=0.01, sides=24, m=M['dark'], bevel=0.006)
    for k in range(12):
        a = k / 12 * math.tau
        vcyl('Bolt', 0.007, 0.012, 0.105 * math.cos(a), 0.105 * math.sin(a), 0.055, 6, m=M['steel'])
    vcyl('Riser', 0.052, 0.6, z=0.05, sides=20, m=M['pipe'])
    for k in range(8):
        vcyl(f'Jacket{k}', 0.066, 0.055, z=0.075 + k * 0.07, sides=20, m=M['aerogel'], bevel=0.006)
        vcyl('Strap', 0.068, 0.006, z=0.099 + k * 0.07, sides=20, m=M['steel'])
    vcyl('Head', 0.085, 0.07, z=0.65, sides=20, m=M['grey'], bevel=0.008)
    vcyl('HeadCap', 0.05, 0.02, z=0.72, sides=16, m=M['decal'], bevel=0.004)
    beacon(0, 0, 0.74, 0.014)
    ladder((0, 0.068, 0.06), (0, 0.085, 0.68), (0, 1, 0))
    # Stirling hall: four cylinders with cooling fins, crankcase, generator, control cabin.
    blk('Skid', 0.46, 0.2, 0.016, y=-0.3, z=0.01, m=M['dark'], bevel=0.003)
    blk('Block', 0.3, 0.13, 0.08, x=-0.05, y=-0.3, z=0.026, m=M['pumpBlue'], bevel=0.008)
    for i in range(4):
        x = -0.155 + i * 0.07
        vcyl(f'Cyl{i}', 0.022, 0.09, x=x, y=-0.3, z=0.106, m=M['steel'])
        for k in range(4):
            vcyl('CylFin', 0.030, 0.006, x=x, y=-0.3, z=0.118 + k * 0.017, m=M['dark'], sides=12)
        pipe([(x, -0.3, 0.196), (x, -0.3, 0.215), (x, -0.215, 0.215)], 0.006, M['pipe'], flanges=False)
    hcyl('HotHeader', 0.014, 0.27, x=-0.05, y=-0.215, z=0.215, m=M['pipe'])
    hcyl('Gen', 0.048, 0.1, x=0.165, y=-0.3, z=0.076, m=M['white'], bevel=0.004)
    for k in range(4):
        hcyl('GenFin', 0.052, 0.004, x=0.135 + k * 0.02, y=-0.3, z=0.076, m=M['grey'])
    pipe([(0.0, -0.06, 0.2), (0.0, -0.13, 0.2), (0.0, -0.17, 0.215), (0.0, -0.215, 0.215)], 0.014, M['pipe'])
    pipe([(0.04, -0.06, 0.1), (0.04, -0.235, 0.1)], 0.011, M['pumpBlue'])
    blk('Cabin', 0.12, 0.1, 0.1, x=0.36, y=-0.3, z=0.01, m=M['white'], bevel=0.006)
    window((0.36, -0.3505, 0.075), (0, -1, 0), 0.07, 0.03)
    door((0.4205, -0.3, 0.012), (1, 0, 0), 0.045, 0.066)
    # Radiator wings on A-frames, angled to the cold sky, with their headers.
    for s in (-1, 1):
        for k in range(4):
            o = box(f'Fin{s}{k}', (0.32, 0.085, 0.008), (s * 0.3, -0.05 + k * 0.095, 0.4))
            o.rotation_euler = (0, s * 0.35, 0)
            link(o, M['radiator'], bevel=0.002)
        for q in (0.16, 0.44):
            z = 0.4 - (q - 0.3) * math.tan(0.35) * 1.0 - 0.012
            hcyl('Header', 0.009, 0.38, x=s * q, y=0.0925, z=z, axis='Y', m=M['pipe'] if q < 0.3 else M['pumpBlue'], sides=8)
            for y in (-0.06, 0.24):
                post('Leg', (s * q, y, 0.0), (s * q, y, z), 0.006, M['truss'])
        for y in (-0.06, 0.24):
            post('LegX', (s * 0.16, y, 0.03), (s * 0.44, y, 0.32), 0.0032, M['truss'], 4)
        pipe([(s * 0.05, 0.0, 0.5), (s * 0.16, 0.0, 0.5), (s * 0.16, 0.0, 0.445)], 0.010, M['pipe'])


def i_borehole():
    # Melt-probe drill: derrick over the hole, cable drum on a skid, hot-water plant, brine pool.
    link(lathe('Pool', [(0.0, 0.006), (0.2, 0.006)], 32, cap_top=False, cap_bottom=False), M['brine'])
    berm_ring('Collar', 0.19, 0.27, 0.035, M['iceSnow'], seg=36)
    for k in range(9):
        a = k * 2.4
        q = 0.05 + 0.012 * k
        o = sphere('Floe', 0.018 + 0.008 * R.random(), (q * math.cos(a), q * math.sin(a), 0.006), 7, 4)
        o.scale = (1, 0.8, 0.3)
        link(o, M['ice'], smooth_angle=20)
    lattice_tower('Derrick', 0.28, 0.94, bays=9, r=0.0065, taper=0.66)
    blk('Crown', 0.11, 0.11, 0.03, z=0.94, m=M['decal'], bevel=0.005)
    for y in (-0.02, 0.02):
        hcyl('Sheave', 0.034, 0.008, y=y, z=1.0, axis='Y', m=M['steel'], sides=20)
    post('String', (0, 0, 0.0), (0, 0, 0.6), 0.012, M['pipe'], 10)
    vcyl('Probe', 0.022, 0.12, z=0.55, sides=14, m=M['steel'], bevel=0.003)
    post('Umb', (0, 0, 0.67), (0, 0, 1.0), 0.005, M['dark'], 6)
    blk('Floor', 0.3, 0.3, 0.010, z=0.19, m=M['grating'])
    rail([(-0.15, -0.15, 0.2), (0.15, -0.15, 0.2), (0.15, 0.15, 0.2), (-0.15, 0.15, 0.2)], closed=True)
    # Cable drum on a skid, umbilical over the crown.
    blk('Skid', 0.22, 0.18, 0.02, x=-0.36, y=0.24, m=M['dark'], bevel=0.003)
    hcyl('DrumCable', 0.075, 0.1, x=-0.36, y=0.24, z=0.115, axis='Y', sides=24, m=M['pipe'])
    for y in (0.186, 0.294):
        hcyl('DrumSide', 0.09, 0.008, x=-0.36, y=y, z=0.115, axis='Y', sides=24, m=M['yellow'])
        for s in (-1, 1):
            post('DrumLeg', (-0.36 + s * 0.07, y + (y - 0.24) * 0.15, 0.02), (-0.36, y + (y - 0.24) * 0.15, 0.115), 0.006, M['dark'], 5)
    post('Cable', (-0.35, 0.24, 0.188), (-0.03, 0.0, 1.02), 0.0036, M['dark'])
    # Hot-water plant: boiler house, fins, stack, insulated line to the hole.
    blk('Heater', 0.24, 0.19, 0.16, x=0.33, y=0.28, z=0.0, m=M['white'], bevel=0.007)
    roof_rail(0.215, 0.445, 0.19, 0.37, 0.16)
    hvac(0.3, 0.3, 0.16, 0.1, 0.08, 0.04)
    vcyl('Stack', 0.016, 0.16, x=0.41, y=0.24, z=0.16, sides=12, m=M['steel'])
    louvre((0.28, 0.184, 0.1), (0, -1, 0), 0.07, 0.06)
    door((0.38, 0.1845, 0.0), (0, -1, 0), 0.046, 0.068)
    pipe([(0.21, 0.26, 0.06), (0.16, 0.26, 0.06), (0.1, 0.1, 0.06), (0.03, 0.03, 0.06)], 0.013, M['aerogel'])
    pump(0.17, 0.36, 0.0, 0.3)
    blk('Hut', 0.17, 0.13, 0.11, x=0.34, y=-0.32, m=M['decal'], bevel=0.007)
    window((0.31, -0.3855, 0.065), (0, -1, 0), 0.06, 0.032)
    door((0.39, -0.3855, 0.0), (0, -1, 0), 0.044, 0.066, M['white'])
    hvac(0.34, -0.31, 0.11, 0.08, 0.07, 0.03)
    # Spare drill rods and sample cores laid out on the ice.
    for k in range(5):
        hcyl('Rod', 0.007, 0.26, x=-0.3, y=-0.3 - k * 0.017, z=0.012, m=M['steel'], sides=8)
    for k in range(4):
        hcyl('IceCore', 0.010, 0.12, x=-0.05, y=-0.34 - k * 0.026, z=0.014, m=M['ice'], sides=10)
    beacon(0, 0, 0.99, 0.013)
    rocks(16, 0.3, 0.48, 0.018, M['ice'])


def i_seawater():
    # Ocean-water works: evaporation pans crusted with salt, settling tanks, a small refinery.
    for i in range(3):
        x = -0.32 + i * 0.32
        blk('PanFloor', 0.27, 0.34, 0.012, x=x, y=0.27, m=M['dark'])
        for s in (-1, 1):
            blk('PanX', 0.29, 0.012, 0.04, x=x, y=0.27 + s * 0.175, m=M['steel'], bevel=0.002)
            blk('PanY', 0.012, 0.34, 0.04, x=x + s * 0.139, y=0.27, m=M['steel'], bevel=0.002)
        blk('Fill', 0.266, 0.338, 0.004, x=x, y=0.27, z=0.022, m=M['brine'] if i == 1 else M['salt'])
        if i != 1:
            for k in range(11):
                o = sphere('Crust', 0.016 + 0.02 * R.random(), (x - 0.11 + 0.22 * R.random(), 0.13 + 0.28 * R.random(), 0.026), 8, 4)
                o.scale = (1.4, 1.0, 0.35)
                link(o, M['saltStain'] if k % 3 == 0 else M['salt'], smooth_angle=40)
        # Rake bridge over each pan.
        yb = 0.18 + 0.09 * i
        blk('Bridge', 0.3, 0.018, 0.010, x=x, y=yb, z=0.055, m=M['yellow'], bevel=0.002)
        for s in (-1, 1):
            blk('BridgeEnd', 0.012, 0.03, 0.03, x=x + s * 0.145, y=yb, z=0.04, m=M['dark'])
        for k in range(6):
            post('Tine', (x - 0.11 + k * 0.044, yb, 0.055), (x - 0.11 + k * 0.044, yb, 0.026), 0.002, M['steel'], 4)
        pipe([(x, 0.02, 0.05), (x, 0.08, 0.05), (x, 0.1, 0.045)], 0.007, M['pipe'])
        valve((x, 0.045, 0.05), 0.006)
    hcyl('Header', 0.012, 0.92, y=0.02, z=0.05, m=M['pipe'], sides=10)
    for k in range(6):
        blk('HeadLeg', 0.012, 0.02, 0.04, x=-0.42 + k * 0.168, y=0.02, m=M['dark'])
    for k in range(2):
        vtank(f'Tank{k}', 0.095, 0.27, -0.33 + k * 0.215, -0.24, 0, ladder_at=-math.pi / 2, band=M['decal'])
    pipe([(-0.225, -0.24, 0.2), (-0.22, -0.24, 0.2)], 0.01)
    pump(-0.22, -0.12, 0, 0)
    blk('Refinery', 0.24, 0.2, 0.2, x=0.3, y=-0.24, m=M['white'], bevel=0.007)
    blk('Plinth', 0.25, 0.21, 0.03, x=0.3, y=-0.24, m=M['dark'], bevel=0.003)
    roof_rail(0.185, 0.415, -0.335, -0.145, 0.2)
    hvac(0.27, -0.22, 0.2, 0.11, 0.09, 0.045)
    vcyl('Stack', 0.016, 0.28, x=0.38, y=-0.18, z=0.2, sides=12, m=M['steel'])
    beacon(0.38, -0.18, 0.48, 0.011)
    vtank('Column', 0.03, 0.42, 0.1, -0.33, 0, M['steel'], ladder_at=-math.pi / 2)
    door((0.24, -0.3405, 0.0), (0, -1, 0), 0.05, 0.072)
    window((0.33, -0.3405, 0.13), (0, -1, 0), 0.07, 0.034)
    pipe([(0.1, -0.33, 0.45), (0.1, -0.33, 0.47), (0.1, -0.24, 0.47), (0.1, -0.24, 0.12), (0.19, -0.24, 0.12)], 0.007)
    crate(0.0, -0.42, 0, m=M['white'])
    crate(0.45, -0.42, 0, 0.06, 0.045, 0.04, m=M['pumpBlue'])


def i_pad():
    # Levelled ice under bolted insulating plates, so the exhaust doesn't melt a crater.
    link(lathe('Ice', [(0.0, 0.0), (0.5, 0.0), (0.475, 0.022), (0.0, 0.026)], 48), M['iceDark'], smooth_angle=20)
    for r in range(-2, 3):
        for c in range(-2, 3):
            if r * r + c * c > 5:
                continue
            blk(f'Plate{r}{c}', 0.152, 0.152, 0.014, x=c * 0.16, y=r * 0.16, z=0.024, m=M['slab'], bevel=0.003)
            for dx, dy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                vcyl('Bolt', 0.0065, 0.005, c * 0.16 + dx * 0.063, r * 0.16 + dy * 0.063, 0.038, 6, m=M['steel'])
    link(lathe('Ring', [(0.255, 0.0385), (0.270, 0.0385), (0.270, 0.0395), (0.255, 0.0395)], 40, cap_top=False, cap_bottom=False), M['decal'])
    for s in (-1, 1):
        blk('MarkV', 0.022, 0.15, 0.0015, x=s * 0.06, z=0.038, m=M['white'])
    blk('MarkH', 0.1, 0.022, 0.0015, z=0.038, m=M['white'])
    for i in range(12):
        a = i / 12 * math.tau
        x, y = 0.445 * math.cos(a), 0.445 * math.sin(a)
        vcyl('LampFoot', 0.013, 0.008, x, y, 0.022, 8, m=M['dark'])
        vcyl('LampPost', 0.005, 0.03, x, y, 0.028, 6, m=M['decal'])
        lamp_box('Lamp', x, y, 0.064, M['warm'], 0.013)
    berm_ring('Drift', 0.462, 0.5, 0.045, M['iceSnow'], seg=56, rough=0.10, gap=(-math.pi / 2, 0.17))
    for s in (-1, 1):
        blk('Gate', 0.012, 0.012, 0.07, x=s * 0.075, y=-0.48, m=M['decal'])
    rocks(14, 0.46, 0.5, 0.014, M['ice'])


def i_sabatier():
    # Water electrolysis: stacks, a hydrogen sphere larger than the oxygen one, cold plumbing.
    link(lathe('Ice', [(0.0, 0.0), (0.49, 0.0), (0.475, 0.010), (0.0, 0.012)], 32), M['iceDark'])
    sphere_tank('H2', 0.175, -0.22, 0.14, 0.235, band=M['decal'], legs=6)
    sphere_tank('O2', 0.12, 0.23, 0.16, 0.18, band=M['pumpBlue'], legs=5)
    blk('Skid', 0.56, 0.2, 0.016, x=-0.05, y=-0.3, z=0.006, m=M['dark'], bevel=0.003)
    for i in range(5):
        x = -0.265 + i * 0.1
        for k in range(8):
            blk('Cell', 0.066, 0.012, 0.14, x=x, y=-0.36 + k * 0.0155, z=0.03, m=M['steel'] if k % 2 else M['dark'])
        for y in (-0.376, -0.24):
            blk('EndPlate', 0.076, 0.014, 0.155, x=x, y=y, z=0.024, m=M['decal'], bevel=0.002)
        for dx in (-0.032, 0.032):
            post('Tie', (x + dx, -0.38, 0.165), (x + dx, -0.236, 0.165), 0.0032, M['steel'], 5)
        pipe([(x, -0.3, 0.17), (x, -0.3, 0.2)], 0.006, M['steel'], flanges=False)
    hcyl('GasHeader', 0.010, 0.46, x=-0.065, y=-0.3, z=0.2, m=M['steel'], sides=10)
    pipe([(-0.22, -0.3, 0.2), (-0.22, -0.16, 0.2), (-0.22, -0.02, 0.12)], 0.010, M['aerogel'])
    pipe([(0.165, -0.3, 0.2), (0.23, -0.3, 0.2), (0.23, -0.1, 0.12), (0.23, 0.05, 0.12)], 0.009, M['pumpBlue'])
    valve((-0.22, -0.16, 0.2), 0.008)
    blk('Control', 0.13, 0.13, 0.12, x=0.36, y=-0.32, z=0.008, m=M['white'], bevel=0.007)
    window((0.36, -0.3855, 0.09), (0, -1, 0), 0.075, 0.03, M['cool'])
    door((0.2945, -0.32, 0.01), (-1, 0, 0), 0.046, 0.07)
    hvac(0.36, -0.31, 0.128, 0.09, 0.08, 0.035)
    for k in range(3):
        blk('Rad', 0.09, 0.008, 0.13, x=-0.1 + k * 0.1, y=0.44, z=0.05, m=M['radiator'])
        post('RadLeg', (-0.1 + k * 0.1, 0.44, 0), (-0.1 + k * 0.1, 0.44, 0.05), 0.005)
    pump(0.0, -0.13, 0.01)
    rocks(12, 0.4, 0.49, 0.015, M['ice'])


# ── Methane-sea world ─────────────────────────────────────────────────────

def t_hydro():
    # A low weir of ice blocks across a methane river, penstocks into a turbine house.
    blk('Upstream', 1.0, 0.42, 0.075, y=0.285, m=M['methane'])
    blk('Downstream', 1.0, 0.42, 0.02, y=-0.29, m=M['methane'])
    for c in range(3):
        for i in range(9 + c % 2):
            x = -0.44 + (i - 0.5 * (c % 2)) * 0.11
            if abs(x) > 0.46:
                continue
            blk('Weir', 0.106, 0.15 - c * 0.025, 0.046, x=x, m=M['ice'] if (i + c) % 3 else M['iceDark'], bevel=0.008, z=c * 0.047)
    blk('Crest', 0.98, 0.07, 0.012, z=0.142, m=M['grating'])
    for y in (-0.034, 0.034):
        rail([(-0.49, y, 0.154), (0.05, y, 0.154)], 0.03)
    # Spillway gates with hoists.
    for x in (-0.36, -0.22):
        blk('Gate', 0.09, 0.02, 0.1, x=x, y=0.085, z=0.03, m=M['steel'], bevel=0.003)
        for s in (-1, 1):
            blk('GateFrame', 0.010, 0.03, 0.17, x=x + s * 0.052, y=0.085, z=0.02, m=M['decal'], bevel=0.002)
        blk('Hoist', 0.05, 0.03, 0.03, x=x, y=0.085, z=0.18, m=M['pumpBlue'], bevel=0.004)
        blk('GateTop', 0.12, 0.024, 0.010, x=x, y=0.085, z=0.18, m=M['decal'])
    # Penstocks down to the house.
    for x in (0.14, 0.27):
        sweep('Pen', [(x, 0.13, 0.13), (x, 0.0, 0.12), (x, -0.12, 0.07)], 0.028, M['steel'], 14, bend=0.05)
        for y in (0.1, 0.04):
            hcyl('PenRing', 0.033, 0.008, x=x, y=y, z=0.128, axis='Y', m=M['grey'])
        hcyl('Tail', 0.034, 0.06, x=x, y=-0.3, z=0.04, axis='Y', m=M['dark'])
        hcyl('TailRim', 0.039, 0.010, x=x, y=-0.33, z=0.04, axis='Y', m=M['decal'])
    blk('House', 0.34, 0.2, 0.18, x=0.21, y=-0.19, m=M['white'], bevel=0.008)
    blk('HouseBase', 0.36, 0.22, 0.045, x=0.21, y=-0.19, m=M['slab'], bevel=0.005)
    blk('Roof', 0.36, 0.22, 0.014, x=0.21, y=-0.19, z=0.18, m=M['dark'], bevel=0.003)
    hvac(0.14, -0.19, 0.194, 0.11, 0.09, 0.04, fans=1)
    for x in (0.26, 0.32):
        vent(x, -0.17, 0.194, 0.05, 0.011)
    for k in range(3):
        window((0.11 + k * 0.1, -0.2905, 0.13), (0, -1, 0), 0.062, 0.03)
    door((0.3805, -0.19, 0.045), (1, 0, 0), 0.05, 0.074)
    # Switchyard mast and transformer on the bank.
    blk('Bank', 0.2, 0.14, 0.09, x=0.4, y=0.16, m=M['iceDark'], bevel=0.01)
    lattice_tower('Mast', 0.06, 0.5, x=0.41, y=0.17, z=0.09, bays=7, r=0.004, climb=False)
    for z in (0.46, 0.54):
        blk('Arm', 0.15, 0.010, 0.010, x=0.41, y=0.17, z=z, m=M['truss'])
        for s in (-1, 1):
            vcyl('Insul', 0.007, 0.03, 0.41 + s * 0.065, 0.17, z - 0.03, 8, m=M['decal'])
    beacon(0.41, 0.17, 0.59, 0.012)
    for _ in range(9):
        o = sphere('Lump', 0.02 + 0.014 * R.random(), (-0.45 + 0.6 * R.random(), -0.11 - 0.06 * R.random(), 0.012), 7, 4)
        link(o, M['ice'], smooth_angle=20)


def turbine(prefix, tower_h, base_r, top_r, tower_m, nacelle):
    """Tubular tower in flanged sections, with a door and steps, a detailed nacelle and its foundation."""
    vcyl(f'{prefix}Found', 0.14, 0.03, sides=28, m=M['slab'], bevel=0.005)
    for k in range(14):
        a = k / 14 * math.tau
        vcyl('Stud', 0.005, 0.014, (base_r + 0.014) * math.cos(a), (base_r + 0.014) * math.sin(a), 0.03, 6, m=M['steel'])
    vcyl(f'{prefix}Flange', base_r + 0.022, 0.010, z=0.03, sides=24, m=M['grey'])
    prof = [(base_r + (top_r - base_r) * k / 6, 0.04 + tower_h * k / 6) for k in range(7)]
    link(lathe(f'{prefix}Tower', prof, 24), tower_m, smooth_angle=40)
    for k in range(1, 6):
        r = base_r + (top_r - base_r) * k / 6
        link(lathe('Joint', [(r, -0.005), (r + 0.004, 0), (r, 0.005)], 24, cap_top=False, cap_bottom=False), M['grey']).location = (0, 0, 0.04 + tower_h * k / 6)
    door((0, -base_r - 0.002, 0.045), (0, -1, 0), 0.036, 0.062, steps=1)
    w, l, h = nacelle
    z = tower_h + 0.04
    vcyl('Yaw', top_r + 0.010, 0.016, z=z - 0.02, sides=20, m=M['dark'])
    blk(f'{prefix}Nacelle', w, l, h, y=0.02, z=z - h / 2, m=M['white'], bevel=0.014)
    blk('NacBand', w + 0.002, 0.014, h * 0.7, y=0.05, z=z - h * 0.35, m=M['decal'])
    louvre((0, 0.02 + l / 2 + 0.001, z), (0, 1, 0), w * 0.6, h * 0.4, 4)
    for s in (-1, 1):
        louvre((s * (w / 2 + 0.001), 0.045, z), (s, 0, 0), l * 0.3, h * 0.3, 3)
    hcyl('Shaft', 0.022, 0.05, y=0.02 - l / 2 - 0.012, z=z, axis='Y', m=M['dark'])
    rail([(-w * 0.4, 0.0, z + h / 2), (w * 0.4, 0.0, z + h / 2), (w * 0.4, 0.09, z + h / 2), (-w * 0.4, 0.09, z + h / 2)], 0.02, closed=True)
    post('Vane', (0, 0.095, z + h / 2), (0, 0.095, z + h / 2 + 0.05), 0.002, M['steel'], 4)
    beacon(0, 0.05, z + h / 2, 0.011)


def rotor(prefix, R_, chord, blade_m):
    """Rotor in the XZ plane of Blender (three.js XY), hub at the origin, facing Blender -Y (three.js +Z)."""
    o = lathe(f'{prefix}Hub', [(0.040, 0.030), (0.047, 0.012), (0.047, -0.016), (0.040, -0.042), (0.024, -0.064), (0.001, -0.074)], 20)
    o.rotation_euler = (-math.pi / 2, 0, 0)
    link(o, M['white'], smooth_angle=50)
    for i in range(3):
        a = i / 3 * math.tau
        with placed(matrix=Matrix.Rotation(a, 4, 'Y')):
            vcyl('Root', 0.021, 0.036, z=0.034, sides=14, m=M['grey'], bevel=0.003)
            # Aerofoil blade: round root blending into a twisted, tapering section.
            bm = bmesh.new()
            n, m = 12, 10
            prev = None
            for k in range(n + 1):
                t = k / n
                r = 0.06 + (R_ - 0.06) * t
                blend = min(1, t / 0.22)
                blend = blend * blend * (3 - 2 * blend)
                c = chord * (1.0 - 0.78 * t) * (0.55 + 0.45 * blend) if t < 1 else chord * 0.08
                tw = 0.5 * (1 - t) ** 1.5
                ring = []
                for j in range(m):
                    q = j / m * math.tau
                    cx, cy = 0.016 * math.cos(q), 0.016 * math.sin(q)
                    u = (math.cos(q) + 1) / 2
                    ax, ay = c * (0.7 - u), 0.09 * c * math.sin(q) * (1 + 0.9 * u) + 0.03 * c * math.sin(u * math.pi)
                    x, y = cx + (ax - cx) * blend, cy + (ay - cy) * blend
                    ring.append(bm.verts.new((x * math.cos(tw) - y * math.sin(tw), x * math.sin(tw) + y * math.cos(tw) - 0.02 * t * t, r)))
                if prev:
                    for j in range(m):
                        bm.faces.new((prev[j], prev[(j + 1) % m], ring[(j + 1) % m], ring[j]))
                prev = ring
            bm.faces.new(prev)
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            link(mesh_obj(f'{prefix}Blade{i}', bm), blade_m, smooth_angle=50)
            for q in (0.9, 0.96):
                link(box('Tip', (chord * 0.30, 0.012, (R_ - 0.06) * 0.03), (0.0, -0.017, 0.06 + (R_ - 0.06) * q)), M['red2'])


def t_wind():
    # Tall, slow turbine with broad blades for the dense, cold air; tholin grime at the foot.
    turbine('T', 1.06, 0.045, 0.026, M['white'], (0.08, 0.17, 0.08))
    link(lathe('Grime', [(0.0468, 0.045), (0.0462, 0.10), (0.0455, 0.16)], 24, cap_top=False, cap_bottom=False), M['tholin'])
    hvac(0.19, 0.06, 0, 0.1, 0.08, 0.06)
    cable_tray((0.14, 0.05), (0.05, 0.02), 0.034)
    rocks(12, 0.15, 0.3, 0.016, M['tholin'])


def t_wind_rotor():
    rotor('TR', 0.5, 0.11, M['blade'])


def t_floater():
    # Anchored platform on two pontoons: separation column, spherical tanks, a crane, mooring lines.
    for y in (-0.28, 0.28):
        o = lathe(f'Pontoon{y}', [(0.03, -0.45), (0.062, -0.42), (0.08, -0.36), (0.08, 0.36), (0.062, 0.42), (0.03, 0.45)], 24)
        o.rotation_euler = (0, math.pi / 2, 0)
        o.location = (0, y, 0.03)
        link(o, M['float'], smooth_angle=50)
        for x in (-0.36, -0.12, 0.12, 0.36):
            hcyl('Hoop', 0.084, 0.010, x=x, y=y, z=0.03, m=M['dark'], sides=24)
        for x in (-0.3, -0.1, 0.1, 0.3):
            post('Col', (x, y, 0.09), (x, y, 0.13), 0.016, M['grey'], 10)
            post('ColX', (x, y, 0.10), (x, 0, 0.125), 0.006, M['truss'], 4)
    blk('Deck', 0.88, 0.78, 0.018, z=0.127, m=M['grating'], bevel=0.003)
    for k in range(5):
        blk('Beam', 0.86, 0.012, 0.018, y=-0.3 + k * 0.15, z=0.110, m=M['dark'])
    blk('Edge', 0.885, 0.785, 0.008, z=0.132, m=M['yellow'])
    rail([(-0.435, -0.385, 0.145), (0.435, -0.385, 0.145), (0.435, 0.385, 0.145), (-0.435, 0.385, 0.145)], 0.034, closed=True)
    vtank('Column', 0.05, 0.6, -0.22, 0.12, 0.145, ladder_at=-math.pi / 2, band=M['decal'])
    for z in (0.36, 0.56):
        vcyl('Plat', 0.078, 0.005, -0.22, 0.12, z, 18, m=M['grating'])
        rail([(-0.22 + 0.075 * math.cos(k / 9 * math.tau), 0.12 + 0.075 * math.sin(k / 9 * math.tau), z + 0.005) for k in range(9)], 0.026, closed=True)
    beacon(-0.22, 0.12, 0.77, 0.013)
    with placed((0, 0, 0.145)):
        for x, b in ((0.08, M['decal']), (0.31, M['pumpBlue'])):
            sphere_tank('Tank', 0.092, x, -0.14, 0.12, band=b, legs=5)
        pipe([(0.08, -0.14, 0.04), (-0.05, -0.14, 0.04), (-0.05, 0.12, 0.04), (-0.17, 0.12, 0.04)], 0.008)
        blk('Hut', 0.24, 0.16, 0.12, x=0.22, y=0.23, m=M['white'], bevel=0.007)
        for x in (0.18, 0.27):
            window((x, 0.1495, 0.075), (0, -1, 0), 0.06, 0.032)
        door((0.0995, 0.23, 0.0), (-1, 0, 0), 0.046, 0.07)
        hvac(0.2, 0.24, 0.12, 0.11, 0.08, 0.035, fans=1)
        dish_antenna((0.31, 0.26, 0.15), 0.035, 0.7)
        pump(-0.05, 0.27, 0, 0)
        crate(-0.33, 0.3, 0, m=M['white'])
        crate(-0.33, -0.02, 0, rz=1.57)
        # Pedestal crane with a lattice boom.
        vcyl('CranePed', 0.022, 0.12, -0.33, -0.25, 0, 14, m=M['yellow'], bevel=0.003)
        blk('CraneCab', 0.05, 0.045, 0.045, -0.33, -0.25, 0.12, m=M['yellow'], bevel=0.005)
        window((-0.3045, -0.25, 0.145), (1, 0, 0), 0.034, 0.022, M['cool'])
        for s in (-1, 1):
            post('Jib', (-0.32, -0.25 + s * 0.012, 0.15), (-0.03, -0.33 + s * 0.004, 0.32), 0.004, M['yellow'], 4)
        for k in range(7):
            t = k / 7
            post('JibX', (-0.32 + 0.29 * t, -0.262 - 0.08 * t, 0.15 + 0.17 * t), (-0.32 + 0.29 * (t + 0.14), -0.238 - 0.08 * (t + 0.14), 0.15 + 0.17 * (t + 0.14)), 0.002, M['yellow'], 3)
        post('JibRope', (-0.03, -0.33, 0.32), (-0.03, -0.33, 0.12), 0.0014, M['dark'], 3)
        for x in (-0.4, 0.4):
            for y in (-0.36, 0.36):
                vcyl('Bitt', 0.010, 0.02, x, y, 0, 8, m=M['dark'])
    for x, y in ((-0.43, -0.38), (0.43, -0.38), (-0.43, 0.38), (0.43, 0.38)):
        post('Moor', (x, y, 0.14), (x * 1.12, y * 1.25, -0.02), 0.0036, M['dark'])
        lamp_box('Corner', x, y, 0.187, M['cool'], 0.012)
    link(box('Wet', (1.0, 0.9, 0.004), (0, 0, 0.002)), M['methane'])


def t_seabuoy():
    # Spar buoy: float collar, instrument mast, a small radioisotope battery with its fins.
    link(lathe('Collar', [(0.0, 0.0), (0.18, 0.0), (0.2, 0.035), (0.2, 0.065), (0.18, 0.1), (0.1, 0.12), (0.0, 0.12)], 32), M['float'], smooth_angle=35)
    link(lathe('Stripe', [(0.2015, 0.040), (0.2015, 0.060)], 32, cap_top=False, cap_bottom=False), M['white'])
    for k in range(6):
        a = k / 6 * math.tau
        post('Eye', (0.16 * math.cos(a), 0.16 * math.sin(a), 0.105), (0.16 * math.cos(a), 0.16 * math.sin(a), 0.13), 0.006, M['steel'], 6)
    rail([(0.12 * math.cos(k / 8 * math.tau), 0.12 * math.sin(k / 8 * math.tau), 0.118) for k in range(8)], 0.045, closed=True)
    lattice_tower('Spar', 0.07, 0.38, z=0.115, bays=6, r=0.004, taper=0.35, climb=False)
    vcyl('RTG', 0.034, 0.11, z=0.125, sides=16, m=M['dark'], bevel=0.003)
    for i in range(10):
        a = i / 10 * math.tau
        o = box(f'RTGFin{i}', (0.034, 0.004, 0.09), (0.05 * math.cos(a), 0.05 * math.sin(a), 0.18))
        o.rotation_euler = (0, 0, a)
        link(o, M['grey'])
    blk('Pod', 0.13, 0.085, 0.065, z=0.495, m=M['white'], bevel=0.008)
    with on((0, -0.043, 0.528), (0, -1, 0)):
        link(cyl('Lens', 0.020, 0.012, 14, rot=(math.pi / 2, 0, 0)), M['dark'])
        link(cyl('LensG', 0.014, 0.016, 14, rot=(math.pi / 2, 0, 0)), M['cool'])
    panel_box((0.066, 0, 0.528), (1, 0, 0), 0.04, 0.04, 0.012)
    dish_antenna((-0.035, 0, 0.585), 0.032, 0.5)
    post('Whip', (0.045, 0.02, 0.56), (0.045, 0.02, 0.77), 0.0025, M['steel'], 4)
    for k in range(3):
        a = k / 3 * math.tau
        post('Cup', (0.02, -0.02, 0.625), (0.02 + 0.024 * math.cos(a), -0.02 + 0.024 * math.sin(a), 0.625), 0.0015, M['steel'], 4)
        link(sphere('CupB', 0.007, (0.02 + 0.026 * math.cos(a), -0.02 + 0.026 * math.sin(a), 0.625), 7, 4), M['decal'])
    post('CupPost', (0.02, -0.02, 0.56), (0.02, -0.02, 0.627), 0.002, M['steel'], 4)
    beacon(0.0, 0.03, 0.56, 0.013, M['warm'])
    link(box('Wet', (0.5, 0.5, 0.004), (0, 0, 0.002)), M['methane'])


# ── Rocky worlds ──────────────────────────────────────────────────────────

def b_wind():
    # Three-blade turbine on a tubular tower with a concrete-and-regolith foundation.
    slab('Slab', 0.44, 0.44)
    turbine('W', 0.86, 0.035, 0.022, M['white'], (0.07, 0.15, 0.07))
    hvac(0.15, 0.14, 0.02, 0.1, 0.08, 0.06)
    cable_tray((0.11, 0.11), (0.04, 0.04), 0.034)
    rocks(14, 0.24, 0.34, 0.016)


def b_wind_rotor():
    rotor('WR', 0.36, 0.075, M['blade'])


def b_geothermal():
    # Two wellheads with valve trees, a separator, a binary-cycle turbine hall and an air-cooled condenser.
    slab('Slab', 0.96, 0.94)
    for x, y in ((-0.35, 0.30), (-0.35, -0.03)):
        vcyl('Cellar', 0.07, 0.02, x, y, 0.02, 20, m=M['dark'], bevel=0.003)
        vcyl('Casing', 0.022, 0.05, x, y, 0.04, 12, m=M['steel'])
        blk('TreeA', 0.045, 0.045, 0.03, x, y, 0.09, m=M['red2'], bevel=0.004)
        vcyl('TreeB', 0.016, 0.04, x, y, 0.12, 10, m=M['steel'])
        blk('TreeC', 0.04, 0.04, 0.03, x, y, 0.16, m=M['red2'], bevel=0.004)
        for z, d in ((0.105, (-1, 0, 0)), (0.175, (0, -1, 0)), (0.175, (0, 1, 0))):
            valve((x + d[0] * 0.028, y + d[1] * 0.028, z), 0.007, d)
        valve((x, y, 0.2), 0.008)
        pipe([(x + 0.02, y, 0.175), (-0.24, y, 0.175), (-0.24, 0.13, 0.175), (-0.11, 0.13, 0.175)], 0.014, M['aerogel'])
        rail([(x - 0.085, y - 0.085, 0.02), (x + 0.085, y - 0.085, 0.02), (x + 0.085, y + 0.085, 0.02), (x - 0.085, y + 0.085, 0.02)], 0.04, closed=True)
    htank('Sep', 0.065, 0.3, -0.05, 0.13, 0.15, 'Y', band=M['decal'])
    # Turbine hall with roof plant.
    blk('Hall', 0.36, 0.24, 0.18, x=0.24, y=-0.29, z=0.02, m=M['white'], bevel=0.007)
    blk('Plinth', 0.37, 0.25, 0.03, x=0.24, y=-0.29, z=0.02, m=M['dark'], bevel=0.003)
    for k in range(4):
        blk('Pilaster', 0.012, 0.252, 0.165, x=0.065 + k * 0.1167, y=-0.29, z=0.03, m=M['grey'], bevel=0.002)
    blk('HallRoof', 0.38, 0.26, 0.014, x=0.24, y=-0.29, z=0.2, m=M['grey'], bevel=0.003)
    roof_rail(0.06, 0.42, -0.41, -0.17, 0.214)
    hvac(0.17, -0.28, 0.214, 0.12, 0.09, 0.04, fans=2)
    vent(0.34, -0.25, 0.214, 0.06, 0.014)
    shutter((0.355, -0.4115, 0.022), (0, -1, 0), 0.09, 0.105, lit=True)
    for k in range(2):
        window((0.125 + k * 0.115, -0.4115, 0.14), (0, -1, 0), 0.07, 0.032)
    pipe([(-0.05, -0.03, 0.15), (-0.05, -0.08, 0.15), (-0.05, -0.23, 0.12), (0.06, -0.23, 0.12)], 0.015, M['aerogel'])
    # Air-cooled condenser: a raised deck of fans on a braced frame.
    for x in (0.06, 0.24, 0.42):
        for y in (0.03, 0.37):
            post('ACCLeg', (x, y, 0.02), (x, y, 0.25), 0.007, M['truss'])
    for y in (0.03, 0.37):
        post('ACCX', (0.06, y, 0.03), (0.24, y, 0.24), 0.0034, M['truss'], 4)
        post('ACCX', (0.42, y, 0.03), (0.24, y, 0.24), 0.0034, M['truss'], 4)
    blk('ACCDeck', 0.42, 0.40, 0.04, x=0.24, y=0.2, z=0.25, m=M['grey'], bevel=0.004)
    for k in range(9):
        blk('Tube', 0.42, 0.018, 0.012, x=0.24, y=0.03 + k * 0.0425, z=0.238, m=M['radiator'])
    for i in range(2):
        for j in range(2):
            fan(0.14 + i * 0.2, 0.105 + j * 0.19, 0.29, 0.078, 0.03, 6)
    rail([(0.035, 0.005, 0.29), (0.445, 0.005, 0.29), (0.445, 0.395, 0.29), (0.035, 0.395, 0.29)], closed=True)
    ladder((0.03, 0.2, 0.02), (0.03, 0.2, 0.3), (-1, 0, 0))
    pipe([(0.38, -0.17, 0.12), (0.38, -0.08, 0.12), (0.38, -0.05, 0.27), (0.38, 0.0, 0.27)], 0.014, M['steel'])
    # Reinjection pumps, and the steam vent (plume added in code).
    pump(-0.28, -0.3, 0.02, 0, 1.3)
    pump(-0.28, -0.38, 0.02, 0, 1.3)
    vcyl('Vent', 0.026, 0.40, x=-0.05, y=-0.2, z=0.02, sides=16, m=M['steel'])
    for z in (0.12, 0.26, 0.38):
        vcyl('VentRing', 0.031, 0.010, x=-0.05, y=-0.2, z=z, sides=16, m=M['decal'])
    vcyl('Silencer', 0.038, 0.06, x=-0.05, y=-0.2, z=0.42, sides=16, m=M['dark'], bevel=0.003)
    crate(-0.4, -0.36, 0.02, m=M['white'], rz=1.57)


MODELS = {
    'I_berm': i_berm, 'I_thermal': i_thermal, 'I_borehole': i_borehole, 'I_seawater': i_seawater,
    'I_pad': i_pad, 'I_sabatier': i_sabatier,
    'T_hydro': t_hydro, 'T_wind': t_wind, 'T_wind_rotor': t_wind_rotor, 'T_floater': t_floater, 'T_seabuoy': t_seabuoy,
    'B_wind': b_wind, 'B_wind_rotor': b_wind_rotor, 'B_geothermal': b_geothermal,
}

ROTOR_AT = {'T_wind_rotor': ('T_wind', (0, -0.14, 1.06)), 'B_wind_rotor': ('B_wind', (0, -0.12, 0.86))}


def main():
    reset()
    make_materials()
    objs = {}
    for name, fn in MODELS.items():
        start = len(PARTS)
        fn()
        objs[name] = join(PARTS[start:], name)
    export_glb(list(objs.values()), 'worlds.glb')
    if not DO_RENDER:
        return
    # Contact sheet: 4 x 3 on a regolith plain, rotors on their towers.
    tiles = [k for k in objs if k not in ROTOR_AT]
    for i, k in enumerate(tiles):
        objs[k].location = ((i % 4) * 1.35, -(i // 4) * 1.35, 0)
    for k, (tower, off) in ROTOR_AT.items():
        t = objs[tower].location
        objs[k].location = (t[0] + off[0], t[1] + off[1], t[2] + off[2])
    setup_render()
    camera((2.0, -8.4, 5.6), (2.0, -1.6, 0.2), lens=40)
    render('worlds_sheet', res=(1800, 1300))


if __name__ == '__main__':
    main()
