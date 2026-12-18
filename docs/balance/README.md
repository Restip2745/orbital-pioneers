# Balance runs

`npm run balance -- <seeds> <sols> <out-dir> <eager|fuel-first>` runs the auto-player (`src/sim/autoplayer.ts`) and writes `report.md` + `runs.json`.

- [`eager/`](eager/report.md): answers every request and shipping suggestion while fuel lasts.
- [`fuel-first/`](fuel-first/report.md): first cargo brings a landing pad, Sabatier plant and ice mine; keeps 600 t of methalox back for life support; empty fuel runs only for a nearly full load.
- [`robots-first/`](robots-first/report.md): fuel-first, plus all robots go down early by the lander-load and the ark keeps building more.
- [`yard-early/`](yard-early/report.md), [`yard-late/`](yard-late/report.md), [`yard-robots/`](yard-robots/report.md), [`yard-max/`](yard-max/report.md): players aiming for the second ark (3000 sols, see the last section).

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

## 2026-12-18: can the second ark be built? (20 seeds × 3000 sols ≈ 9 Earth years)

Until now the auto-player never built the shipyard, so no run could reach the second ark. Four new strategies play for it, all on top of fuel-first:

- **yard-early**: shipyard queued at sol 20, the ark's whole hold handed to the yard once it stands.
- **yard-late**: shipyard once an outpost is a 基地 (Lv3); the ark's hold goes over only once the ground makes its own electronics.
- **yard-robots**: yard-late timing (in practice ~sol 117, robots grow outposts to Lv3 fast) plus robots-first.
- **yard-max**: yard-robots, plus landers lift parts and polymers on ark fuel, up to 4 Sabatier plants at launch-pad outposts, no fuel runs from them.

All four: once an outpost has 40 people it plans 研究站 → 無塵電子廠 → 重型發射場 → 質量投射器 and keeps adding mines and ice mines it can pay for itself; 10 crew move into the yard; the ark's fab line makes the electronics the yard and outposts wait for, and landers bring them down.

| | yard-early | yard-late | yard-robots | yard-max |
|---|---|---|---|---|
| Shipyard built | 20/20 | 15/20 | 20/20 | 20/20 |
| An outpost reaches 殖民鎮 (Lv4) | 19/20 | 14/20 | 19/20 | 19/20 |
| **Second ark finished by sol 3000** | **2/20** | **8/20** | **13/20** | **11/20** |
| Finished (Earth years after arrival) | 4.3, 8.3 | 4.1–8.6 | 5.1–9.0, median 6.5 | 5.1–8.9 |
| Lifted by launch pad / mass driver (median t) | 588 | 2298 | 2745 | 2711 |
| Ground population at sol 3000 (median) | 67 | 118 | 139 | 221 |

The 7 yard-robots runs that hadn't finished were played on to sol 6000 (~18 years): 3 more finished (sols 3173, 3813, 5642), so **16 of 20** get there in the end.

Reading:

- **The second ark is reachable by play; no numbers were changed.** About 3,240 t has to reach orbit; the mass drivers and launch pads carry ~85 % of it, the ark's own hold ~15 %. Landers barely help: the ground has no fuel to spare for their ascent.
- **Building the yard first hurts.** The early yard drains the ark's metal and parts while the first outpost still needs beds, so the colony stalls (median 67 people) and only 2 of 20 finish. A Lv4 outpost with its own clean room comes first, the yard after.
- **Planning the 'second ark' buildings too early stalls the colony too**: planned buildings reserve materials the outpost needs for habitats (a quick test with the plan from sol 20 kept the ground at ~20 people). The player waits for 40 people before planning them.
- **What finishes last is polymers and parts, not metal or water.** The mass driver only takes metal and water; polymers (200 t), parts (220 t) and electronics go by rocket, and the 居住與休眠艙 (120 t polymers) usually finishes last. (The next section shows the real limit was polymer production on the ground.)
- **The failures that never finish** are colonies that didn't get going: 2 of 20 stayed at a handful of people (one ran out of electronics with its parts stuck on the ground and no clean room), 1 was wiped out late, 1 was still short of 60 t of polymers at sol 6000.
- Never reached in any run: 星球上的第一個孩子 (the hibernation ark carries no embryos) and 殖民地自立 (500 people on the ground; the best runs reach 300–700 only after the ark is done).

## 2026-12-18: rockets load what the mass driver can't, and more chem plants (Jeff approved the cargo order)

- **Game change**: at an outpost that also has a mass driver, the launch pad's rockets now load electronics, polymers and parts first, and metal and water only after (`stepLaunches`). Before, they lifted metal first, which the mass driver carries anyway.
- On its own this made little difference: finished runs got ~170 sols faster (median), but no more runs finished (yard-robots 13 → 11 of 20, within the noise of these runs). The polymers simply weren't on the ground: chem plants make 0.15 t a sol and the fabs and buildings use most of it.
- **Player change (auto-player only)**: once the yard stands, an outpost the player is growing for it keeps adding chem plants while polymers grow by under 0.6 t a sol (up to 8) and fabs while parts grow by under 0.5 t a sol (up to 5), paid from its own stock.

20 seeds × 3000 sols, second ark finished (first section's runs → cargo order only → cargo order + chem plants):

| | yard-early | yard-late | yard-robots | yard-max |
|---|---|---|---|---|
| Finished by sol 3000 | 2 → 2 → **6**/20 | 8 → 8 → **5**/20 | 13 → 11 → **14**/20 | 11 → 9 → **15**/20 |
| Median sol finished | 2095 → 2095 → 1653 | 2021 → 2197 → 1386 | 2171 → 1997 → **1318** | 2252 → 2165 → 1594 |
| Earth years (finished runs) | | 3.4–6.3 | 2.9–6.7 | 3.3–8.0 |
| Ground population at sol 3000 (median) | 67 → 67 → 97 | 118 → 117 → 68 | 139 → 134 → 158 | 221 → 200 → **542** |

- With enough polymers the second ark now takes **about 4 years** in a well-run game (yard-robots median sol 1318), and 3 of 4 runs finish within 9 years (yard-max).
- yard-max's colony also grows much larger (median 542 on the ground): its extra Sabatier plants and chem plants come with solar and a busier economy that keeps waking sleepers.
- yard-late got worse: its outposts are smaller when the yard goes up, and extra chem plants and fabs take hands and power they needed. Growing the economy for the ark pays off only once the colony stands (robots-first gets there fastest).
- 殖民地自立 (500 people and a year self-sufficient) is still never reached, even in yard-max runs with 500+ people: the year-long self-sufficiency streak keeps breaking. Worth a look separately.

## 2026-12-18: natural births and what 殖民地自立 measures (Jeff)

**Why 殖民地自立 never happened**: the year-long count reset whenever any outpost's food, water or oxygen *rate* dipped below zero or its power fell short for a moment, even with hundreds of tonnes in store. A dust storm, a new facility drawing power before its solar was up, or a few more mouths before the next greenhouse each did it. In 6000-sol runs with ~1,000 people on the ground the longest count was ~270 sols; a year is ~333.

Changes:

- **Natural births** (`BIRTHS_PER_ADULT_YEAR` = 0.025, Jeff's ask): an outpost that is at least a 聚落, has 10+ adults, a free bed and 60 sols of balanced life support has ~25 births per 1,000 adults a year. Children eat (half) and take beds from birth and join the workforce at 18 (as gestated children already did). The first one at each outpost is announced. 星球上的第一個孩子 counts them too.
- **Self-sufficient now means living without the ark** (recommended, waiting for Jeff to confirm): a sol counts unless the ark shipped food, water or oxygen down, an outpost with people has stores of any of them that would run out within 60 sols at the current rate, or its power can't cover life support (industry brownouts don't count). `Game.selfSupporting`, `SELF_RESERVE_SOLS`.

20 seeds, before → after:

| | yard-robots, 3000 sols | yard-max, 3000 sols | yard-max, 6000 sols |
|---|---|---|---|
| 殖民地自立 reached | 0 → **4**/20 (median sol 2744) | 0 → **10**/20 (median sol 2414, ~7 years) | **13**/20 |
| First child born | 0 → 17/20 (median sol 1138) | 0 → 15/20 (median sol 1339) | 15/20 |
| Second ark finished | 14 → 14/20 | 15 → 15/20 | 15/20 |
| Ground population at the end (median) | 158 → 165 | 542 → 549 | 956 |

- 殖民地自立 is now reachable: about 7 years into a well-run game, once 500 people are on the ground. Runs that never get 500 down still miss it, which is the point of the milestone.
- Births start late (median ~3.5 years): outposts keep their beds full with sleepers from the ark, and a family only has a child when there is a free bed. Over 18 years births roughly make up for deaths; the population mostly grows by waking sleepers. The first generation born here comes of age around sol 6,000+, so births matter for the colony after the ark's sleepers are all down.
