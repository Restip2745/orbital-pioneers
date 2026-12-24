# Fine models for the new-game opening

These scripts make `public/hero/*`: the crew's suit, robot and rooms seen only in the opening
(`src/render/prologue/hero`). They are far finer than the game's own models and are fetched as
separate files when a new game starts, so the single-file build does not grow. If a file is
missing, the opening falls back to the ordinary models.

Needs Python 3.13 with `bpy==5.3.1 pillow numpy opencv-python-headless`. The scripts expect to sit
in `/tmp/work/{hum,room,bot}` and write to `/home/user/orbital-pioneers/public/hero`; change the
paths at the top of each file to run them elsewhere.

| Folder | What | Run |
| --- | --- | --- |
| `hum` | The body the suit is cut on and the suit's cloth. MakeHuman data (CC0) from the npm package `ara3d-data@1.4.0`, unpacked to `/tmp/work/npm/ara3d-data`; only its data files are read. | `trims.py`, `simeva.py` (cloth, ~3 min) |
| `room` | Stasis deck and bridge, light baked with Cycles. | `decals.py`, `bake.py 2048 80` (~30 min), `bridge.py 2048 72`, then `pack.py tiles deck lit dark bridge blit bdark` |
| `bot` | Robot (NASA-punk: head and collar follow the robot portraits, plain painted shells on a slim body, woven covers at neck and waist that bend with the bones), pressure suit, hull section, welding torch. `prev.py OUT robot` or `prev.py OUT eva` renders a quick look. | `robot.py`, `eva.py`, `hull.py` |

People and robot share one 56-bone skeleton whose bones rest unrotated. There are no animation
clips: `rig.ts` and `actor.ts` work out every pose while the game runs (planted feet, two-bone
reach, gaze).
