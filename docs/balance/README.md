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

## 2026-12-16: why the ground population stalls near 90

Traced seed BAL003 sol by sol (outpost 新曙光, autonomous, fuel-first):

| Sol | People | Beds | Free labour | Built so far |
|---|---|---|---|---|
| 50 | 44 | 44 | 37 | 3 habitats, 4 reactors, 1 Sabatier, 2 ice mines, mine/chem/fab |
| 100 | 44 | 44 | 10 | + 3 Sabatiers, 4 ice mines, 5 solar, robot works |
| 300 | 44 | 44 | 7 | + 6 more solar arrays |
| 400 | 44 | 56 | ~0 | first new habitat in 350 sols |

- **Root cause: the outpost runs out of hands, not fuel.** The autonomous manager keeps queueing staffed facilities (each Sabatier, ice mine, mine, chem plant takes 2–3 workers). Once the staff they need equals the people and robots on site, free labour is zero and nothing gets built, including the habitats. Beds stay full, so no more colonists are sent down, so no new workers arrive. With the material stock sitting there, the queue doesn't move for hundreds of sols.
- The manager's priorities feed it: every Sabatier plant (150 kW) causes a power shortfall, the answer is more solar or reactors, and extra Sabatiers are suggested whenever the ark has under 1,000 t of fuel (nearly always). Habitats for waiting sleepers come near the end of the list.
- One mine, one chem plant and one fab make 0.16 t metal, 0.13 t polymer and 0.07 t parts a sol; a 12-bed habitat needs 6 / 6 / 2. Nothing ever suggests a second one.
- Quick experiment (not kept): keeping a quarter of the workforce free and moving habitats up got the same outpost to 104 people by sol 50, but then it stopped building mines and solar, ran short of power and water, and fell to 7 people by sol 400. The manager's build order needs rebalancing as a whole, not one rule at a time.
