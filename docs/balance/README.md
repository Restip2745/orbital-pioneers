# Balance runs

`npm run balance -- <seeds> <sols> <out-dir> <eager|fuel-first>` runs the auto-player (`src/sim/autoplayer.ts`) and writes `report.md` + `runs.json`.

- [`eager/`](eager/report.md): answers every request and shipping suggestion while fuel lasts.
- [`fuel-first/`](fuel-first/report.md): first cargo brings a landing pad, Sabatier plant and ice mine; keeps 600 t of methalox back for life support; empty fuel runs only for a nearly full load.
- [`robots-first/`](robots-first/report.md): fuel-first, plus all robots go down early by the lander-load and the ark keeps building more.

The reports in these folders are from after the manager rework below; the first two sections describe the runs before it.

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

## 2026-12-16: outpost manager rework (Jeff chose a full rebalance)

`baseAdvice` (the autonomous manager's build order) now keeps two budgets:

- **Hands**: a facility that needs staff is only started while a quarter of the workforce (at least 3) stays free to build (`builderReserve`). When hands run out, beds and colonists come next.
- **Power**: a facility that draws power is only started when the clear-sky surplus, counting what is already being built, covers it; otherwise solar or a reactor first. A base's first oxygen, water, food, metal, polymer and parts producers are exempt (`essential`), so a tight budget can't block them forever.

And the order changed: beds for waiting sleepers right after the basics; a second or third mine / chem plant / fab when that material is under 10 t; at most 2 Sabatier plants (3 when the ark is below 300 t), and only with water to spare; colonists are only called down when air, water and food cover them, otherwise the producer comes first.

20 seeds × 700 sols, before → after:

| | eager before | eager after | fuel-first before | fuel-first after | robots-first after |
|---|---|---|---|---|---|
| Ground population at sol 700 (median) | 90 | 183 | 90 | 106 | 112 |
| Peak ground population (median) | 118 | 196 | 100 | 117 | 113 |
| Deaths, all runs | 548 | 528 | 201 | 186 | 108 |
| Ark tanks ran dry | 20/20 | 20/20 | 5/20 | 12/20 | 3/20 |
| First self-sufficient outpost | 11/20 | 20/20 | 9/20 | 19/20 | 20/20 |

- The labour deadlock is gone: every run now reaches a self-sufficient outpost, and the eager player's colony doubles.
- **Robots first** (Jeff's question): sending all 40 robots down early and building more on the ark cuts deaths by 40 % and saves fuel (dry in 3/20 runs instead of 12/20), but doesn't raise the population ceiling much. Robots are 0.6 of a person's labour, a lander carries 13 of them against 24 people, and the ark only has metal and parts for a few dozen more. More hands help the outpost build faster; what caps the population now is beds, which wait on parts (one fab makes 0.08 t a sol, and it needs electronics from the ark) and on the fuel to bring people down.
- Most deaths left are overcrowding: habitats wear out without spare parts and people end up without beds. Parts supply is the next balance question.

## 2026-12-16: parts supply (Jeff: tune it for a more balanced game)

Where parts came from and went: a ground fab made 0.08 t a sol (the ark's fab line makes 1 t a sol from the same metal and polymer), and every building, a habitat included, broke down at the same rate and took 0.5 t to repair. A broken habitat loses its beds, so overcrowding deaths followed parts shortages.

Changes:

- Ground fab: 0.25 t of parts a sol (uses 0.2 t metal and 0.06 t polymer), a quarter of the ark's line.
- Shells with no machinery (habitat, regolith berm, landing pad) break down at a fifth of the machine rate (`BuildingDef.wear`).
- The first landing pad and Sabatier plant now come right after air and water in the manager's order, and like the other first producers skip the hands and power checks: without them every lander trip costs the ark three times the fuel.

20 seeds × 700 sols, after the manager rework → after these changes:

| | eager | fuel-first | robots-first |
|---|---|---|---|
| Deaths, all runs | 528 → **171** | 186 → **40** | 108 → **65** |
| Ground population at sol 700 (median) | 183 → 146 | 106 → 90 | 112 → 116 |
| Ark tanks ran dry | 20/20 → 20/20 (median sol 129) | 12/20 → 5/20 | 3/20 → 1/20 |
| First self-sufficient outpost | 20/20 → 20/20 | 19/20 → 19/20 | 20/20 → 19/20 |

- Deaths fall by a half to four fifths under every strategy; overcrowding and starvation from broken habitats mostly go away.
- The population ceiling (90–150 with ~850 sleepers still aboard) is now set by **fuel to bring people down**, not by parts or hands. The eager player spends its fuel on building cargo and runs dry; the careful players keep fuel by not sending people. Ground fuel can't refill the ark fast (lifting 1 t up costs ~2 t more), so this is the next decision: how many sleepers should a well-played colony get down in the first 700 sols?

## 2026-12-16: landing the ark as the last resort (Jeff's idea)

`ark-landing` strategy: fuel-first; once the ark is below 500 t of methalox it probes flat ground near the first outpost, and below 150 t it waits for its landers and lands the ark there (everyone aboard wakes on the ground; the ark base is run by hand from the manager's advice).

- **As the game is, the ark can never land.** Deorbit and touchdown take 1.05 × orbital speed (~4.5 km/s); with the nuclear-thermal engine (Isp 900 s) that is 40 % of the ark's mass in hydrogen. Even with every cargo hold empty and nobody aboard, the lightest preset (3,500 t dry + 1,600 t hydrogen) needs ~2,150 t; the hibernation ark needs ~2,400 t with its sleepers. Every preset carries 1,600 t (the factory ark 2,400 t for 2,540 t needed), and hydrogen can't be made again. In 20 runs the ark landed 0 times (`ark-landing/`).
- **Test with aerobraking** (first tried at 35 %): if the thin CO₂ air and a heat shield take most of the speed and the engine only does the last 35 % (~1.6 km/s, ~900 t of hydrogen), the ark landed in every run where its methalox got that low (5 of 20) and brought ~950–990 people down at once. Ground population in those runs: 600–980 at sol 700 instead of ~20–90. One run lost 384 people to thirst right after landing, so the ark base needs water ready nearby.

**Jeff chose the heat shield (2026-12-16).** The engine now kills 40 % of the orbital speed (`ARK_ENTRY_ENGINE_SHARE`), so a fully loaded ark on arrival still can't land (it needs ~1,780 t), but once its methalox and cargo are down it can (~1,100–1,300 t). Entry risk on surveyed ground went from 2 % to 4 %, and the landing check warns when the ark's water won't last its people 60 sols. `ark-landing/` is the run with this: the ark landed in all 5 runs whose methalox got below 150 t, with ~990 people aboard; ground population in those runs 600–980 at sol 700.
