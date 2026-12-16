"""
Orbital Dawn: low-detail field-team figures (EVA crew member and survey rover).

Run headless (from the repo root):

    "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --factory-startup --python tools/blender/crew.py

Outputs:
    src/models/crew.glb       two root meshes: "Astronaut" and "Rover"
    docs/models/crew_*.png    preview renders

Model contract: sizes in metres (astronaut ~1.85 m, rover ~1.5 m tall),
base at y = 0, up +Y, front toward +Z (Blender: up +Z, front -Y).
They are seen from hundreds of metres away, so they are deliberately chunky
and low-poly: silhouette, a white suit and a few lights are what reads.
"""

import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from common import *  # noqa: E402,F403

M = {}


def make_materials():
    M['suit'] = mat('Suit', srgb(0xe8e6e0), metal=0.0, rough=0.7)
    M['suitDark'] = mat('SuitDark', srgb(0x55585e), metal=0.2, rough=0.6)
    M['stripe'] = mat('Stripe', srgb(0xe07020), metal=0.0, rough=0.5)
    M['visor'] = mat('Visor', srgb(0xb08a3a), metal=1.0, rough=0.12)
    M['lamp'] = mat('Lamp', srgb(0x302818), rough=0.4, emit=srgb(0xfff0c8), emit_strength=6.0)
    M['body'] = mat('RoverBody', srgb(0xcfd2d4), metal=0.3, rough=0.5)
    M['wheel'] = mat('Wheel', srgb(0x2c2e31), metal=0.3, rough=0.8)
    M['panel'] = mat('Panel', srgb(0x1b2a52), metal=0.5, rough=0.3)
    M['eye'] = mat('Eye', srgb(0x0a1a20), rough=0.3, emit=srgb(0x7fe3ff), emit_strength=5.0)
    M['beacon'] = mat('Beacon', srgb(0x301a08), rough=0.4, emit=srgb(0xffb040), emit_strength=6.0)


def build_astronaut():
    start = len(PARTS)
    for sx in (-1, 1):
        x = sx * 0.11
        link(box(f'Boot{sx}', (0.15, 0.28, 0.12), (x, -0.03, 0.06)), M['suitDark'], bevel=0.02)
        link(strut(f'Leg{sx}', (x, 0, 0.11), (x * 0.95, 0, 0.88), 0.085, 8), M['suit'])
        link(strut(f'Arm{sx}', (sx * 0.28, 0, 1.36), (sx * 0.33, -0.10, 0.88), 0.065, 8), M['suit'])
        link(sphere(f'Glove{sx}', 0.07, (sx * 0.335, -0.11, 0.84), 8, 6), M['suitDark'])
        link(box(f'Shoulder{sx}', (0.16, 0.24, 0.06), (sx * 0.26, 0, 1.40)), M['stripe'], bevel=0.02)
    link(box('Hips', (0.34, 0.26, 0.16), (0, 0, 0.90)), M['suitDark'], bevel=0.03)
    link(box('Torso', (0.48, 0.32, 0.52), (0, 0, 1.18)), M['suit'], bevel=0.05)
    link(box('ChestUnit', (0.22, 0.06, 0.14), (0, -0.18, 1.20)), M['suitDark'], bevel=0.015)
    link(box('Backpack', (0.42, 0.22, 0.58), (0, 0.26, 1.20)), M['suit'], bevel=0.04)
    link(box('BackpackCap', (0.36, 0.06, 0.12), (0, 0.38, 1.40)), M['suitDark'], bevel=0.015)
    link(sphere('Helmet', 0.17, (0, 0, 1.62), 12, 8), M['suit'])
    visor = sphere('Visor', 0.14, (0, -0.075, 1.61), 12, 8)
    visor.scale = (0.95, 0.8, 0.75)
    link(visor, M['visor'])
    link(box('HelmetLamp', (0.05, 0.03, 0.03), (0.12, -0.12, 1.74)), M['lamp'])
    return join(PARTS[start:], 'Astronaut')


def build_rover():
    start = len(PARTS)
    wz = 0.19
    for sx in (-1, 1):
        for k, y in enumerate((-0.48, 0.0, 0.48)):
            link(cyl(f'Wheel{sx}{k}', 0.19, 0.14, 12, loc=(sx * 0.52, y, wz), rot=(0, math.pi / 2, 0)), M['wheel'], bevel=0.015)
            link(cyl(f'Hub{sx}{k}', 0.07, 0.16, 8, loc=(sx * 0.53, y, wz), rot=(0, math.pi / 2, 0)), M['body'])
        # Rocker-bogie arms.
        link(strut(f'Rocker{sx}', (sx * 0.45, -0.48, wz), (sx * 0.45, 0.10, 0.42), 0.03, 6), M['suitDark'])
        link(strut(f'Bogie{sx}', (sx * 0.45, 0.0, wz), (sx * 0.45, 0.48, wz), 0.03, 6), M['suitDark'])
        link(strut(f'BogieUp{sx}', (sx * 0.45, 0.24, wz), (sx * 0.45, 0.10, 0.42), 0.03, 6), M['suitDark'])
    link(box('Chassis', (0.78, 1.15, 0.26), (0, 0, 0.50)), M['body'], bevel=0.03)
    link(box('Stripe', (0.80, 0.10, 0.08), (0, -0.40, 0.50)), M['stripe'])
    link(box('Deck', (0.92, 1.05, 0.03), (0, 0.06, 0.66)), M['panel'], bevel=0.008)
    # Sensor mast with a camera head (the "eyes" glow so it reads at night).
    link(strut('Mast', (0, -0.40, 0.64), (0, -0.40, 1.32), 0.035, 8), M['suitDark'])
    link(box('Head', (0.30, 0.14, 0.13), (0, -0.40, 1.38)), M['body'], bevel=0.02)
    for sx in (-1, 1):
        link(box(f'Eye{sx}', (0.07, 0.02, 0.05), (sx * 0.08, -0.48, 1.38)), M['eye'])
    # Sampling arm folded down in front, with a drill head near the ground.
    link(strut('ArmA', (0.20, -0.58, 0.48), (0.22, -0.82, 0.30), 0.03, 6), M['suitDark'])
    link(strut('ArmB', (0.22, -0.82, 0.30), (0.22, -0.80, 0.08), 0.025, 6), M['suitDark'])
    link(cyl('Drill', 0.04, 0.10, 8, loc=(0.22, -0.80, 0.05), r2=0.015), M['body'])
    link(strut('Antenna', (-0.30, 0.45, 0.66), (-0.30, 0.45, 1.05), 0.01, 6), M['suitDark'])
    link(sphere('Beacon', 0.04, (-0.30, 0.45, 1.07), 8, 6), M['beacon'])
    return join(PARTS[start:], 'Rover')


def main():
    reset()
    make_materials()
    astro = build_astronaut()
    rover = build_rover()
    export_glb([astro, rover], 'crew.glb')
    if not DO_RENDER:
        return
    # Previews: side by side for detail, then a group at game-like distance.
    astro.location = (-0.9, 0, 0)
    rover.location = (0.7, 0, 0)
    rover.rotation_euler = (0, 0, math.radians(-30))
    setup_render()
    camera((-1.6, -4.4, 1.6), (-0.1, 0, 0.8), lens=50)
    render('crew_closeup', res=(1600, 1000))
    # A small survey party seen from ~60 m, as on the ground in the game.
    import random
    random.seed(4)
    for i in range(5):
        src = astro if i < 3 else rover
        o = src.copy()
        bpy.context.collection.objects.link(o)
        o.location = (random.uniform(-6, 6), random.uniform(-4, 6), 0)
        o.rotation_euler = (0, 0, random.uniform(0, math.tau))
    camera((-14, -28, 15), (0, 1, 0.5), lens=50)
    render('crew_group', res=(1600, 1000))


if __name__ == '__main__':
    main()
