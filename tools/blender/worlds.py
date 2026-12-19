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
from buildings import M, vcyl, hcyl, blk, dome, post, light, slab, lattice_tower  # noqa: E402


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
    courses = 6
    for c in range(courses):
        t = c / courses
        z = 0.06 * c
        rx, ry = 0.46 * math.cos(t * 1.25), 0.36 * math.cos(t * 1.25)
        n = max(6, int(24 * math.cos(t * 1.25)))
        for i in range(n):
            a = (i + 0.5 * (c % 2)) / n * math.tau
            x, y = rx * math.cos(a), ry * math.sin(a)
            if y < -0.2 and abs(x) < 0.09 and c < 3:
                continue  # airlock opening
            o = box(f'Brick{c}_{i}', (0.1 * max(0.5, rx / 0.46) + 0.04, 0.07, 0.058), (x, y, z + 0.029))
            o.rotation_euler = (0, 0, math.atan2(ry * math.cos(a), -rx * math.sin(a)))
            link(o, M['ice'] if (i + c) % 3 else M['iceDark'], bevel=0.008, segments=1)
    o = sphere('Cap', 0.2, (0, 0, 0.3), 20, 10)
    o.scale = (1.1, 0.85, 0.35)
    link(o, M['ice'], smooth_angle=80)
    # Airlock tunnel, door and lights.
    hcyl('Lock', 0.065, 0.2, y=-0.38, z=0.07, axis='Y', m=M['white'], bevel=0.004)
    blk('LockDoor', 0.08, 0.01, 0.1, y=-0.485, z=0.02, m=M['dark'])
    light('LockLight', 0, -0.49, 0.13, M['warm'])
    for k, (x, y) in enumerate([(0.14, 0.08), (-0.12, 0.12)]):
        vcyl(f'Vent{k}', 0.02, 0.1, x, y, 0.3, 10, m=M['grey'])
        vcyl(f'VentCap{k}', 0.03, 0.012, x, y, 0.4, 10, m=M['dark'])
    blk('Rad', 0.02, 0.22, 0.16, x=0.44, y=0.15, m=M['radiator'])


def i_thermal():
    # Heat-pipe well: an insulated riser from the warm ocean, a Stirling plant, radiators to the cold sky.
    vcyl('Wellhead', 0.12, 0.05, sides=20, m=M['dark'], bevel=0.006)
    vcyl('Riser', 0.06, 0.62, z=0.05, sides=16, m=M['pipe'])
    for k in range(5):
        vcyl(f'Jacket{k}', 0.068, 0.025, z=0.1 + k * 0.12, sides=16, m=M['aerogel'])
    vcyl('Head', 0.09, 0.08, z=0.66, sides=16, m=M['grey'], bevel=0.008)
    link(sphere('Tip', 0.025, (0, 0, 0.77), 8, 6), M['red'])
    # Stirling engine block: four cylinders and a generator.
    blk('Block', 0.3, 0.2, 0.14, y=-0.27, m=M['grey'], bevel=0.01)
    for i in range(4):
        vcyl(f'Cyl{i}', 0.03, 0.08, x=-0.11 + i * 0.075, y=-0.27, z=0.14, m=M['dark'])
    hcyl('Gen', 0.05, 0.12, x=0.2, y=-0.27, z=0.07, axis='X', m=M['white'])
    post('Feed', (0, -0.06, 0.2), (0, -0.2, 0.2), 0.018, M['pipe'])
    post('Ret', (0.05, -0.06, 0.12), (0.05, -0.18, 0.12), 0.014, M['grey'])
    # Radiator wings on A-frames, angled to the cold sky.
    for s in (-1, 1):
        for k in range(3):
            o = box(f'Fin{s}{k}', (0.34, 0.11, 0.012), (s * 0.3, 0.03 + k * 0.13 - 0.05, 0.4))
            o.rotation_euler = (0, s * 0.35, 0)
            link(o, M['radiator'], bevel=0.003)
        post(f'Leg{s}', (s * 0.3, 0.1, 0), (s * 0.3, 0.1, 0.38), 0.01, M['truss'])
        post(f'LegB{s}', (s * 0.3, -0.06, 0), (s * 0.3, -0.06, 0.38), 0.01, M['truss'])
        post(f'Manifold{s}', (s * 0.06, 0.03, 0.5), (s * 0.18, 0.03, 0.45), 0.014, M['pipe'])
    link(lathe('Ice', [(0.0, 0.0), (0.2, 0.0), (0.16, 0.015), (0.0, 0.015)], 24), M['iceDark'])


def i_borehole():
    # Melt-probe drill: derrick over the hole, cable drum on a skid, hot-water plant, brine pool.
    link(lathe('Pool', [(0.0, 0.0), (0.2, 0.0), (0.2, 0.012), (0.0, 0.012)], 24), M['brine'])
    link(lathe('Collar', [(0.2, 0.0), (0.24, 0.0), (0.24, 0.03), (0.2, 0.03)], 24), M['iceDark'], bevel=0.004)
    lattice_tower('Derrick', 0.26, 0.98, bays=7, r=0.008)
    blk('Crown', 0.12, 0.12, 0.05, z=0.96, m=M['decal'], bevel=0.005)
    link(lathe('Sheave', [(0.0, -0.008), (0.04, -0.008), (0.04, 0.008), (0.0, 0.008)], 16), M['dark']).location = (0, 0, 1.02)
    post('String', (0, 0, 0.0), (0, 0, 0.95), 0.012, M['pipe'])
    blk('Floor', 0.3, 0.3, 0.03, z=0.18, m=M['grating'])
    # Cable drum on a skid.
    blk('Skid', 0.22, 0.16, 0.03, x=-0.34, y=0.22, m=M['dark'])
    hcyl('Drum', 0.08, 0.13, x=-0.34, y=0.22, z=0.11, axis='Y', sides=20, m=M['grey'])
    hcyl('DrumCable', 0.083, 0.1, x=-0.34, y=0.22, z=0.11, axis='Y', sides=20, m=M['pipe'])
    post('Cable', (-0.34, 0.22, 0.19), (0, 0, 0.98), 0.004, M['dark'])
    # Hot-water plant and control hut.
    blk('Heater', 0.24, 0.2, 0.18, x=0.3, y=0.25, m=M['white'], bevel=0.01)
    for k in range(3):
        blk(f'HeaterFin{k}', 0.2, 0.01, 0.1, x=0.3, y=0.36 + k * 0.03, z=0.05, m=M['radiator'])
    vcyl('Stack', 0.02, 0.18, x=0.36, y=0.22, z=0.18, m=M['grey'])
    post('HotLine', (0.18, 0.2, 0.05), (0.05, 0.05, 0.05), 0.014, M['pipe'])
    blk('Hut', 0.18, 0.14, 0.12, x=0.32, y=-0.3, m=M['decal'], bevel=0.008)
    light('HutWin', 0.32, -0.375, 0.07, M['warm'], 0.03)
    light('Beacon', 0, 0, 1.06, M['red'], 0.02)


def i_seawater():
    # Ocean-water works: evaporation pans crusted with salt, settling tanks, a small refinery.
    for i in range(3):
        x = -0.3 + i * 0.3
        blk(f'Pan{i}', 0.27, 0.34, 0.04, x=x, y=0.22, m=M['dark'], bevel=0.004)
        blk(f'Fill{i}', 0.24, 0.31, 0.012, x=x, y=0.22, z=0.032, m=M['brine'] if i == 1 else M['salt'])
        if i != 1:
            for k in range(4):
                o = sphere(f'Crust{i}{k}', 0.03, (x - 0.08 + (k % 2) * 0.15, 0.14 + (k // 2) * 0.16, 0.044), 8, 5)
                o.scale = (1.4, 1.0, 0.35)
                link(o, M['saltStain'])
    post('Header', (-0.44, 0.03, 0.06), (0.44, 0.03, 0.06), 0.012, M['pipe'])
    for k in range(2):
        vcyl(f'Tank{k}', 0.1, 0.3, x=-0.3 + k * 0.23, y=-0.22, sides=20, m=M['white'], bevel=0.006)
        dome(f'TankTop{k}', 0.1, x=-0.3 + k * 0.23, y=-0.22, z=0.3, m=M['white'], squash=0.4)
        blk(f'TankBand{k}', 0.205, 0.205, 0.012, x=-0.3 + k * 0.23, y=-0.22, z=0.15, m=M['decal'])
    blk('Refinery', 0.24, 0.22, 0.24, x=0.3, y=-0.22, m=M['grey'], bevel=0.01)
    blk('Column', 0.06, 0.06, 0.42, x=0.3, y=-0.3, z=0.0, m=M['white'])
    vcyl('Stack', 0.02, 0.5, x=0.38, y=-0.15, m=M['grey'])
    light('StackLight', 0.38, -0.15, 0.52, M['red'], 0.02)
    light('Win', 0.3, -0.335, 0.15, M['warm'], 0.04)
    post('Pipe', (0.18, -0.22, 0.12), (-0.07, -0.22, 0.12), 0.012, M['pipe'])


def i_pad():
    # Levelled ice under bolted insulating plates, so the exhaust doesn't melt a crater.
    link(lathe('Ice', [(0.0, 0.0), (0.5, 0.0), (0.47, 0.03), (0.0, 0.03)], 40), M['iceDark'])
    for r in range(-2, 3):
        for c in range(-2, 3):
            if r * r + c * c > 5:
                continue
            blk(f'Plate{r}{c}', 0.15, 0.15, 0.014, x=c * 0.16, y=r * 0.16, z=0.03, m=M['slab'], bevel=0.003)
            for k, (dx, dy) in enumerate([(-1, -1), (1, -1), (1, 1), (-1, 1)]):
                blk(f'Bolt{r}{c}{k}', 0.012, 0.012, 0.006, x=c * 0.16 + dx * 0.06, y=r * 0.16 + dy * 0.06, z=0.044, m=M['dark'])
    for k in range(4):
        a = k / 4 * math.tau + math.pi / 4
        o = box(f'Mark{k}', (0.12, 0.025, 0.004), (0.3 * math.cos(a), 0.3 * math.sin(a), 0.046))
        o.rotation_euler = (0, 0, a)
        link(o, M['decal'])
    for i in range(8):
        a = i / 8 * math.tau
        vcyl(f'LampPost{i}', 0.008, 0.04, 0.45 * math.cos(a), 0.45 * math.sin(a), 0.03, 6, m=M['dark'])
        light(f'Lamp{i}', 0.45 * math.cos(a), 0.45 * math.sin(a), 0.075, M['warm'], 0.02)


def i_sabatier():
    # Water electrolysis: stacks, a hydrogen sphere larger than the oxygen one, cold plumbing.
    for name, r, x, y in (('H2', 0.2, -0.2, 0.08), ('O2', 0.14, 0.24, 0.12)):
        link(sphere(name, r, (x, y, r + 0.07), 24, 14), M['white'], smooth_angle=60)
        for k in range(4):
            a = k / 4 * math.tau + math.pi / 4
            post(f'{name}Leg{k}', (x + r * 0.6 * math.cos(a), y + r * 0.6 * math.sin(a), 0), (x + r * 0.7 * math.cos(a), y + r * 0.7 * math.sin(a), r + 0.07), 0.01, M['grey'])
        vcyl(f'{name}Band', r + 0.004, 0.02, x, y, r + 0.06, 24, m=M['decal'])
    for i in range(4):
        blk(f'Stack{i}', 0.07, 0.16, 0.18, x=-0.22 + i * 0.12, y=-0.3, m=M['grey'], bevel=0.006)
        blk(f'StackCap{i}', 0.072, 0.16, 0.02, x=-0.22 + i * 0.12, y=-0.3, z=0.18, m=M['dark'])
    post('H2Line', (-0.2, -0.22, 0.12), (-0.2, -0.1, 0.12), 0.012, M['white'])
    post('O2Line', (0.14, -0.22, 0.12), (0.22, 0.0, 0.12), 0.01, M['decal'])
    blk('Rad', 0.3, 0.02, 0.16, x=0.0, y=0.4, m=M['radiator'])
    light('Win', 0.0, -0.385, 0.1, M['cool'], 0.025)


# ── Methane-sea world ─────────────────────────────────────────────────────

def t_hydro():
    # A low weir of ice blocks across a methane river, penstocks into a turbine house.
    blk('Upstream', 1.0, 0.34, 0.03, y=0.3, m=M['methane'])
    blk('Downstream', 1.0, 0.3, 0.02, y=-0.32, m=M['methane'])
    for i in range(9):
        blk(f'Weir{i}', 0.1, 0.14, 0.14, x=-0.44 + i * 0.11, y=0.0, m=M['ice'] if i % 2 else M['iceDark'], bevel=0.01)
    blk('Crest', 0.98, 0.05, 0.02, y=0.0, z=0.14, m=M['grey'])
    blk('House', 0.3, 0.22, 0.22, x=0.2, y=-0.04, z=0.0, m=M['white'], bevel=0.012)
    blk('Roof', 0.32, 0.24, 0.02, x=0.2, y=-0.04, z=0.22, m=M['dark'])
    for k in range(3):
        light(f'Win{k}', 0.1 + k * 0.1, -0.155, 0.14, M['warm'], 0.025)
    for x in (-0.25, -0.1):
        hcyl(f'Pen{x}', 0.035, 0.3, x=x, y=0.0, z=0.1, axis='Y', m=M['grey'])
        hcyl(f'PenOut{x}', 0.04, 0.05, x=x, y=-0.17, z=0.05, axis='Y', m=M['dark'])
    lattice_tower('Mast', 0.06, 0.55, x=0.38, y=0.15, bays=4, r=0.005)
    for s in (-1, 1):
        blk(f'Arm{s}', 0.14, 0.012, 0.012, x=0.38, y=0.15, z=0.5 + s * 0.0, m=M['dark'])
    light('MastLight', 0.38, 0.15, 0.58, M['red'], 0.02)


def turbine(prefix, tower_h, base_r, top_r, tower_m, nacelle):
    vcyl(f'{prefix}Found', 0.14, 0.04, sides=16, m=M['slab'])
    vcyl(f'{prefix}Tower', base_r, tower_h, z=0.04, sides=16, r2=top_r, m=tower_m)
    blk(f'{prefix}Nacelle', nacelle[0], nacelle[1], nacelle[2], y=0.02, z=tower_h + 0.04 - nacelle[2] / 2, m=M['white'], bevel=0.01)
    light(f'{prefix}Beacon', 0, 0.05, tower_h + 0.04 + nacelle[2] / 2, M['red'], 0.02)
    blk(f'{prefix}Door', 0.03, 0.01, 0.06, y=-base_r - 0.002, z=0.04, m=M['dark'])


def rotor(prefix, R, chord, blade_m):
    """Rotor in the XZ plane of Blender (three.js XY), hub at the origin, facing Blender -Y (three.js +Z)."""
    link(sphere(f'{prefix}Hub', 0.045, (0, 0, 0), 14, 8), M['white'], smooth_angle=60)
    o = cyl(f'{prefix}Spinner', 0.045, 0.06, 14, loc=(0, -0.04, 0), rot=(math.pi / 2, 0, 0), r2=0.0)
    link(o, M['white'], smooth_angle=60)
    for i in range(3):
        a = i / 3 * math.tau
        # Tapered, slightly twisted blade from root to tip.
        bm = bmesh.new()
        n = 6
        prev = None
        for k in range(n + 1):
            t = k / n
            r = 0.04 + (R - 0.04) * t
            c = chord * (1.0 - 0.7 * t) * (0.6 if k == 0 else 1.0)
            tw = 0.35 * (1 - t)
            th = 0.012 * (1 - 0.6 * t)
            pts = [(-c * 0.3, -th), (c * 0.7, -th * 0.4), (c * 0.7, th * 0.4), (-c * 0.3, th)]
            ring = []
            for (u, v) in pts:
                uu = u * math.cos(tw) - v * math.sin(tw)
                vv = u * math.sin(tw) + v * math.cos(tw)
                # blade along local Z (radius), chord along X, thickness along Y
                x, y, z = uu, vv, r
                ring.append(bm.verts.new((x * math.cos(a) + z * math.sin(a), y, -x * math.sin(a) + z * math.cos(a))))
            if prev:
                for j in range(4):
                    bm.faces.new((prev[j], prev[(j + 1) % 4], ring[(j + 1) % 4], ring[j]))
            else:
                bm.faces.new(list(reversed(ring)))
            prev = ring
        bm.faces.new(prev)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        link(mesh_obj(f'{prefix}Blade{i}', bm), blade_m, smooth_angle=40)


def t_wind():
    # Tall, slow turbine with broad blades for the dense, cold air; tholin grime at the foot.
    turbine('T', 1.06, 0.045, 0.026, M['white'], (0.08, 0.17, 0.08))
    vcyl('Grime', 0.047, 0.1, z=0.04, sides=16, m=M['tholin'])
    blk('Inverter', 0.1, 0.08, 0.07, x=0.18, y=0.05, m=M['grey'], bevel=0.006)


def t_wind_rotor():
    rotor('TR', 0.5, 0.11, M['blade'])


def t_floater():
    # Anchored platform on two pontoons: separation column, spherical tanks, a crane, mooring lines.
    for y in (-0.28, 0.28):
        o = cyl(f'Pontoon{y}', 0.08, 0.72, 20, loc=(0, y, 0.03), rot=(0, math.pi / 2, 0))
        link(o, M['float'], bevel=0.01)
        for s in (-1, 1):
            link(sphere(f'PontoonCap{y}{s}', 0.08, (s * 0.36, y, 0.03), 16, 8), M['float'], smooth_angle=60)
        for x in (-0.25, 0.0, 0.25):
            post(f'Col{y}{x}', (x, y, 0.08), (x, y, 0.12), 0.02, M['grey'])
    blk('Deck', 0.86, 0.76, 0.03, z=0.12, m=M['grating'], bevel=0.004)
    blk('Rail', 0.86, 0.01, 0.03, y=-0.38, z=0.15, m=M['decal'])
    blk('Rail2', 0.86, 0.01, 0.03, y=0.38, z=0.15, m=M['decal'])
    vcyl('Column', 0.055, 0.6, x=-0.22, y=0.1, z=0.15, sides=16, m=M['white'])
    for k in range(4):
        vcyl(f'ColRing{k}', 0.062, 0.015, x=-0.22, y=0.1, z=0.25 + k * 0.12, sides=16, m=M['grey'])
    light('ColLight', -0.22, 0.1, 0.77, M['red'], 0.02)
    for x in (0.1, 0.3):
        link(sphere(f'Tank{x}', 0.1, (x, -0.12, 0.27), 20, 12), M['white'], smooth_angle=60)
        vcyl(f'TankSkirt{x}', 0.06, 0.05, x=x, y=-0.12, z=0.15, m=M['grey'])
    blk('Hut', 0.22, 0.16, 0.13, x=0.2, y=0.2, z=0.15, m=M['white'], bevel=0.008)
    light('HutWin', 0.2, 0.118, 0.23, M['warm'], 0.03)
    post('CraneMast', (-0.35, -0.25, 0.15), (-0.35, -0.25, 0.45), 0.012, M['decal'])
    post('CraneJib', (-0.35, -0.25, 0.45), (-0.05, -0.32, 0.4), 0.008, M['decal'])
    for k, (x, y) in enumerate([(-0.43, -0.38), (0.43, -0.38), (-0.43, 0.38), (0.43, 0.38)]):
        post(f'Moor{k}', (x, y, 0.12), (x * 1.12, y * 1.25, -0.02), 0.004, M['dark'])
    blk('Wet', 1.0, 0.9, 0.004, z=0.0, m=M['methane'])


def t_seabuoy():
    # Spar buoy: float collar, instrument mast, a small radioisotope battery with its fins.
    link(lathe('Collar', [(0.0, 0.0), (0.18, 0.0), (0.2, 0.04), (0.18, 0.1), (0.1, 0.12), (0.0, 0.12)], 20), M['float'], smooth_angle=50)
    vcyl('Stripe', 0.19, 0.02, z=0.05, sides=20, m=M['white'])
    vcyl('Spar', 0.03, 0.52, z=0.12, sides=10, m=M['grey'])
    vcyl('RTG', 0.05, 0.1, z=0.14, sides=12, m=M['dark'])
    for i in range(6):
        a = i / 6 * math.tau
        o = box(f'RTGFin{i}', (0.06, 0.006, 0.09), (0.07 * math.cos(a), 0.07 * math.sin(a), 0.19))
        o.rotation_euler = (0, 0, a)
        link(o, M['dark'])
    blk('Pod', 0.14, 0.08, 0.07, z=0.5, m=M['white'], bevel=0.006)
    post('Whip', (0.05, 0, 0.57), (0.05, 0, 0.75), 0.004, M['dark'])
    blk('Vane', 0.04, 0.005, 0.05, x=-0.08, z=0.6, m=M['decal'])
    light('Lamp', 0, 0, 0.66, M['warm'], 0.025)
    blk('Wet', 0.5, 0.5, 0.004, z=0.0, m=M['methane'])


# ── Rocky worlds ──────────────────────────────────────────────────────────

def b_wind():
    # Three-blade turbine on a tubular tower with a concrete-and-regolith foundation.
    slab('Slab', 0.3, 0.3)
    turbine('W', 0.86, 0.035, 0.022, M['white'], (0.07, 0.15, 0.07))
    blk('Inverter', 0.1, 0.08, 0.07, x=0.2, y=0.06, m=M['grey'], bevel=0.006)
    blk('Stripe', 0.072, 0.072, 0.03, z=0.12, m=M['decal'])


def b_wind_rotor():
    rotor('WR', 0.36, 0.075, M['blade'])


def b_geothermal():
    # Two wellheads with valve trees, a separator, a binary-cycle turbine hall and an air-cooled condenser.
    slab('Slab', 0.95, 0.9)
    for k, (x, y) in enumerate([(-0.33, 0.28), (-0.33, -0.05)]):
        vcyl(f'Cellar{k}', 0.07, 0.03, x, y, 0.02, 16, m=M['dark'])
        vcyl(f'Tree{k}', 0.025, 0.16, x, y, 0.05, 10, m=M['decal'])
        for j in range(2):
            hcyl(f'Valve{k}{j}', 0.03, 0.02, x=x, y=y, z=0.1 + j * 0.06, axis='X', m=M['dark'])
        post(f'Flow{k}', (x, y, 0.18), (-0.12, 0.12, 0.18), 0.016, M['steel'])
    # Separator vessel on saddles.
    hcyl('Sep', 0.07, 0.3, x=-0.05, y=0.12, z=0.14, axis='Y', m=M['white'], bevel=0.006)
    for s in (-1, 1):
        blk(f'Saddle{s}', 0.12, 0.03, 0.08, x=-0.05, y=0.12 + s * 0.1, z=0.02, m=M['dark'])
    # Turbine hall.
    blk('Hall', 0.34, 0.22, 0.2, x=0.22, y=-0.26, z=0.02, m=M['white'], bevel=0.01)
    blk('HallRoof', 0.36, 0.24, 0.02, x=0.22, y=-0.26, z=0.22, m=M['dark'])
    for k in range(3):
        light(f'HallWin{k}', 0.12 + k * 0.1, -0.375, 0.15, M['warm'], 0.025)
    post('ToHall', (-0.05, -0.03, 0.14), (0.1, -0.18, 0.14), 0.016, M['steel'])
    # Air-cooled condenser: a raised deck of fans.
    for x in (0.05, 0.38):
        for y in (0.04, 0.36):
            post(f'ACCLeg{x}{y}', (x, y, 0.02), (x, y, 0.26), 0.01, M['truss'])
    blk('ACCDeck', 0.38, 0.36, 0.05, x=0.215, y=0.2, z=0.26, m=M['grey'], bevel=0.004)
    for i in range(2):
        for j in range(2):
            x, y = 0.125 + i * 0.18, 0.11 + j * 0.18
            vcyl(f'FanRing{i}{j}', 0.075, 0.03, x, y, 0.31, 20, m=M['dark'])
            for b in range(3):
                o = box(f'Fan{i}{j}{b}', (0.12, 0.02, 0.004), (x, y, 0.335))
                o.rotation_euler = (0.2, 0, b / 3 * math.pi)
                link(o, M['steel'])
    post('ToACC', (0.32, -0.15, 0.2), (0.32, 0.04, 0.28), 0.014, M['steel'])
    # Reinjection line back into the ground, and the steam vent (plume added in code).
    post('Reinject', (0.38, -0.05, 0.06), (0.42, 0.4, 0.06), 0.012, M['grey'])
    vcyl('Vent', 0.03, 0.42, x=-0.05, y=-0.2, z=0.02, sides=12, m=M['grey'])
    light('VentLight', -0.05, -0.2, 0.46, M['red'], 0.018)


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
