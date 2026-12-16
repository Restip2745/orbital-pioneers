# Balance runs

`npm run balance -- <seeds> <sols> <out-dir> <eager|fuel-first>` runs the auto-player (`src/sim/autoplayer.ts`) and writes `report.md` + `runs.json`.

- [`eager/`](eager/report.md): answers every request and shipping suggestion while fuel lasts.
- [`fuel-first/`](fuel-first/report.md): first cargo brings a landing pad, Sabatier plant and ice mine; keeps 600 t of methalox back for life support; empty fuel runs only for a nearly full load.

## 2026-12-16: does an early fuel plant stop the ark running dry? (20 seeds × 700 sols)

| | eager | fuel-first |
|---|---|---|
| Ark tanks ran dry | 100 % of runs, median sol 91 | 25 % of runs, median sol 371 |
| Methalox left at sol 700 (median) | 2 t | 498 t |
| Fuel brought up from the ground (median) | 49 t | 691 t |
| First Sabatier plant running (median sol) | 15 | 10 |
| Deaths, all runs | 548 | 201 |
| Ground population at sol 700 (median) | 90 | 90 |
| First self-sufficient outpost reached | 55 %, median sol 322 | 45 %, median sol 398 |

Reading:

- **Running dry is avoidable by play**: building the pad and Sabatier plant first and not spending the last 600 t on building cargo keeps fuel in the tanks in three quarters of runs and cuts deaths by almost two thirds. No fuel numbers were changed.
- **Fix made**: the game advised (and allowed) empty fuel runs for as little as 5–8 t of surplus, but an empty lander burns about 10 t going down, so those trips lost fuel. Fuel runs now need a net gain of at least 5 t (`FUEL_RUN_MIN_GAIN`); the request dialog and the outpost's fuel row show the net gain.
- **Bringing fuel up is expensive by physics**: every tonne lifted from the ground costs about 2 t more for the ascent, so one Sabatier plant (2.5 t/sol) adds well under 1 t/sol to the ark. The ark's 2,400 t is mostly a one-time budget.
- **Population stalls near 90 under both strategies**, with ~880 sleepers still aboard. Fuel is not what holds it back in the fuel-first runs (500 t left), so the next question is what does: housing and building materials, the autonomous outposts' build order, or how this auto-player answers requests.
