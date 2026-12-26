# Balance runs

`npm run balance -- <seeds> <sols> <out-dir> <strategy> [planet] [ark] [protect|study|exploit]` runs the auto-player (`src/sim/autoplayer.ts`) and writes `report.md` + `runs.json`. Always give an `<out-dir>`: the default is this folder. The last three are optional (`-` skips one): the planet and ark ids come from `src/data/planets/` and `src/data/missions.ts`; the last is the answer to the ocean-life question on 塔利斯 c.

Each section below describes the game on its date. The numbers are not re-run when the game changes; for how the worlds compare now, read the difficulty ratings at the end.

Strategies and folders:

- [`eager/`](eager/report.md): answers every request and shipping suggestion while fuel lasts.
- [`fuel-first/`](fuel-first/report.md): first cargo brings a landing pad, Sabatier plant and ice mine; keeps 600 t of methalox back for life support; empty fuel runs only for a nearly full load.
- [`robots-first/`](robots-first/report.md): fuel-first, plus all robots go down early by the lander-load and the ark keeps building more.
- `ice-*/`: 塔利斯 c, every strategy and ark blueprint (section "塔利斯 c").
- `methane-*/`, `tidal-*/`, `superearth-*/`: 瑟蘭 d, 洛溫 e and 葛瑞文 f (a section each).
- [`ark-landing/`](ark-landing/report.md): fuel-first, then lands the ark once its methalox runs low.
- `land-early` ([on 葛瑞文 f](superearth-land-early-hibernation/report.md)): lands the ark at once and grows over the ground.
- [`yard-early/`](yard-early/report.md), [`yard-late/`](yard-late/report.md), [`yard-robots/`](yard-robots/report.md), [`yard-max/`](yard-max/report.md): players aiming for the second ark (3000 sols, section "can the second ark be built?"); [`yard-max-6000/`](yard-max-6000/report.md) plays on to sol 6000.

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
- **Self-sufficient now means living without the ark** (Jeff chose this): a sol counts unless the ark shipped food, water or oxygen down, an outpost with people has stores of any of them that would run out within 60 sols at the current rate, or its power can't cover life support (industry brownouts don't count). `Game.selfSupporting`, `SELF_RESERVE_SOLS`.

20 seeds, before → after:

| | yard-robots, 3000 sols | yard-max, 3000 sols | yard-max, 6000 sols |
|---|---|---|---|
| 殖民地自立 reached | 0 → **4**/20 (median sol 2744) | 0 → **10**/20 (median sol 2414, ~7 years) | **13**/20 |
| First child born | 0 → 17/20 (median sol 1138) | 0 → 15/20 (median sol 1339) | 15/20 |
| Second ark finished | 14 → 14/20 | 15 → 15/20 | 15/20 |
| Ground population at the end (median) | 158 → 165 | 542 → 549 | 956 |

- 殖民地自立 is now reachable: about 7 years into a well-run game, once 500 people are on the ground. Runs that never get 500 down still miss it, which is the point of the milestone.
- Births start late (median ~3.5 years): outposts keep their beds full with sleepers from the ark, and a family only has a child when there is a free bed. Over 18 years births roughly make up for deaths; the population mostly grows by waking sleepers. The first generation born here comes of age around sol 6,000+, so births matter for the colony after the ark's sleepers are all down.

## 2026-12-18: 塔利斯 c (ice shell over an ocean): every strategy and every ark blueprint (10 seeds × 4000 sols ≈ 11 Earth years)

`npm run balance -- 10 4000 docs/balance/ice-<strategy>-<ark> <strategy> ice-shell-ocean <ark> [protect|study|exploit]`. Folders `ice-*`. Each cell: runs that reached it / 10 · median sol. `borehole`, `ocean`, `seawater` are the first 熔冰鑽探站 finished, the first breakthrough to the ocean and the first 海水提取廠. The auto-player answers the ocean decision with 保護海洋 unless told otherwise.

| run | outpost | selfOutpost | born | town | electronics | standing | shipyard | ark2 | arkLanded | borehole | ocean | seawater | wiped | ground end |
| ark-landing-hibernation | 10/10 · 3 | 9/10 · 170 | 7/10 · 391 | — | — | 5/10 · 2533 | — | — | 2/10 · 362 | 7/10 · 1121 | 7/10 · 1242 | — | 0/10 | 441 |
| eager-hibernation | 10/10 · 3 | 8/10 · 259 | 6/10 · 740 | — | — | 2/10 · 2758 | — | — | — | 6/10 · 2313 | 6/10 · 2365 | — | 0/10 | 205 |
| fuel-first-hibernation | 10/10 · 3 | 9/10 · 185 | 7/10 · 397 | — | — | 7/10 · 2533 | — | — | — | 6/10 · 1110 | 6/10 · 1175 | — | 0/10 | 674 |
| robots-first-hibernation | 10/10 · 3 | 10/10 · 130 | 10/10 · 434 | — | — | 4/10 · 1640 | — | — | — | 6/10 · 2206 | 6/10 · 2274 | — | 0/10 | 365 |
| yard-early-hibernation | 10/10 · 3 | 7/10 · 289 | 2/10 · 316 | 6/10 · 62 | 4/10 · 82 | — | 10/10 · 110 | 1/10 · 1462 | — | 2/10 · 496 | 2/10 · 557 | — | 1/10 | 8 |
| yard-late-hibernation | 10/10 · 3 | 8/10 · 1703 | 2/10 · 578 | 7/10 · 65 | 4/10 · 82 | 2/10 · 3266 | 7/10 · 117 | — | — | 1/10 · 191 | 1/10 · 255 | — | 1/10 | 64 |
| yard-max-factory | 10/10 · 3 | 10/10 · 251 | 9/10 · 1041 | 7/10 · 27 | 6/10 · 176 | — | 10/10 · 69 | 6/10 · 702 | — | 6/10 · 862 | 6/10 · 935 | — | 1/10 | 122 |
| yard-max-hibernation | 10/10 · 3 | 9/10 · 262 | 8/10 · 1070 | 10/10 · 49 | 9/10 · 57 | 5/10 · 2542 | 10/10 · 117 | 7/10 · 920 | — | 8/10 · 1186 | 8/10 · 1224 | 1/10 · 1043 | 1/10 | 458 |
| yard-max-hibernation-exploit | 10/10 · 3 | 9/10 · 262 | 8/10 · 1070 | 10/10 · 49 | 9/10 · 57 | 5/10 · 2390 | 10/10 · 117 | 7/10 · 920 | — | 8/10 · 1186 | 8/10 · 1224 | 8/10 · 1314 | 1/10 | 484 |
| yard-max-hibernation-study | 10/10 · 3 | 9/10 · 262 | 8/10 · 1070 | 10/10 · 49 | 9/10 · 57 | 5/10 · 2390 | 10/10 · 117 | 7/10 · 920 | — | 8/10 · 1186 | 8/10 · 1224 | 8/10 · 1314 | 1/10 | 484 |
| yard-max-rush | 10/10 · 3 | 10/10 · 131 | 10/10 · 394 | — | — | 2/10 · 2773 | — | — | — | 9/10 · 1420 | 9/10 · 1487 | — | 0/10 | 266 |
| yard-max-science | 10/10 · 3 | 9/10 · 234 | 7/10 · 1173 | 10/10 · 32 | 9/10 · 64 | 2/10 · 2418 | 10/10 · 117 | 7/10 · 983 | — | 6/10 · 1145 | 6/10 · 1218 | — | 2/10 | 108 |
| yard-max-seed | 10/10 · 3 | 10/10 · 90 | 9/10 · 803 | 10/10 · 26 | 10/10 · 42 | 3/10 · 3851 | 10/10 · 117 | 9/10 · 877 | — | 9/10 · 1078 | 9/10 · 1145 | — | 1/10 | 414 |
| yard-max-vanguard | 10/10 · 3 | 9/10 · 116 | 5/10 · 1005 | 6/10 · 36 | 5/10 · 291 | 3/10 · 3354 | 10/10 · 117 | 5/10 · 1192 | — | 8/10 · 864 | 8/10 · 937 | — | 1/10 | 33 |
| yard-robots-hibernation | 10/10 · 3 | 9/10 · 250 | 9/10 · 686 | 10/10 · 49 | 8/10 · 56 | 5/10 · 2528 | 10/10 · 117 | 7/10 · 1162 | — | 9/10 · 649 | 9/10 · 717 | — | 0/10 | 458 |

Arden, yard-max, same 4000 sols (from `yard-max-6000`): selfOutpost 19/20 · 174, born 15/20 · 1339, standing 11/20 · 2422, ark2 15/20 · 1594.

**What it shows**

- Every milestone the auto-player can reach on Arden it also reaches on 塔利斯 c. With yard-robots or yard-max the second ark is done in 7/10 runs at a median of sol 920–1160, *earlier* than on Arden (sol 1594): a lander's empty round trip is cheaper with no atmosphere to punch through (about 39 t against 57 t), so more cargo goes up per tonne of fuel, and the 溫差熱機 makes the early power problem easier than solar on Arden.
- 殖民地自立 comes at about the same time as on Arden (median sol ~2500, half the runs).
- The first outpost is slower to stand on its own (median sol ~250 against ~174) and the ark's tanks run dry more often (yard-early 8/10, science 7/10), because every landing is fully propulsive: a loaded descent burns about twice what it does on Arden. Fuel runs bring up little (~13 t a trip in the run traced).
- **Dead end found**: when the ark's tanks are empty and all landers are docked, nothing can fly, even with thousands of tonnes of fuel waiting at a ground pad. Many of the small colonies above (all of them for 科學先遣 and 種子方舟, few for 機械先遣 and 軌道工廠) sit at a few to a hundred people for the rest of the game. Arden has the same hole, it just happens less.
- Ark blueprints: 種子方舟 is the best here (ark2 9/10 at sol 877, selfOutpost at sol 90). 軌道工廠 builds the shipyard first (sol 69) but has too few people (6/10). 機械先遣 is the weakest (5/10; in the other half the ground stays at a handful of people with ~280 sleepers still aboard). 快速殖民 has no printer or assembly line, so it can never build the shipyard or a 殖民鎮 unless the player refits the ark; the auto-player never refits.
- The ocean comes too late to matter: the first breakthrough is around sol 1200, after the ark2 median. 謹慎研究 and 照樣開採 give identical milestones (the 海水提取廠 goes up around sol 1300 in 8/10 runs); only 殖民地自立 comes ~150 sols sooner.
- 第一座殖民鎮 and 地面電子自主 only happen under yard-* strategies, because the others don't build the level facilities (same on Arden).

## 瑟蘭 d (methane-sea world), 2026-12-18

`npm run balance -- 10 3000 docs/balance/methane-yard-max-hibernation yard-max methane-sea` (report in `methane-yard-max-hibernation/`), plus a quick 6 × 1500-sol fuel-first check.

| Strategy | selfOutpost | born | town | electronics | standing | ark2 | wiped |
|---|---|---|---|---|---|---|---|
| yard-max-hibernation (10 × 3000) | 7/10 · 331 | 5/10 · 881 | 10/10 · 40 | 8/10 · 58 | 5/10 · 2394 | 6/10 · 1161 | 1/10 |
| fuel-first-hibernation (6 × 1500) | 6/6 · 278 | 2/6 · 844 | — | — | 3/6 · 1066 | — | 0/6 |

**What it shows**

- Every milestone the auto-player reaches on the other worlds it reaches here. The second ark is done in 6/10 runs at a median of sol 1161: between 塔利斯 c (920) and Arden (1594). Parachute landings make lander trips cheap and fuel is never short (the ark ends with ~1,600 t of methalox), so cargo is not the limit; metal and power are.
- The first outpost stands on its own around sol 280–330 (Arden ~174, Talis ~250): heating costs 60% more power per person and the sun gives nothing, so every bed needs a reactor core, a river dam or wind turbines first.
- The auto-player finds a river (甲烷水力站) at 8/10 first outposts; it never annexes the sea, so floating platforms are untested here (unit tests cover them).
- Two runs end with a few dozen people on the ground and the sleepers still aboard (no ark2): colonies that never got enough power to grow. One run starved after sol 2000 (斷糧, overcrowding).

## 洛溫 e (tidally locked world), 2026-12-18

`npm run balance -- 10 3000 docs/balance/tidal-yard-max-hibernation yard-max tidally-locked` (report in `tidal-yard-max-hibernation/`).

| Strategy | selfOutpost | born | town | electronics | standing | ark2 | wiped |
|---|---|---|---|---|---|---|---|
| yard-max-hibernation (10 × 3000) | 10/10 · 214 | 8/10 · 933 | 10/10 · 32 | 9/10 · 344 | 5/10 · 2449 | 3/10 · 1193 | 1/10 |

**What it shows**

- The hardest of the four worlds for the auto-player: the second ark in 3/10 runs (Seran 6/10, Talis 7/10). When it gets there it is as fast as anywhere (median sol 1193).
- The auto-player plays this world with one hand tied: it never builds convoy routes (so no power lines), never annexes the day side for solar or the night side for ice. It lives only on what a band outpost has: weak solar at the sunward edge, wind and the reactor core elsewhere. The new mechanics are covered by unit tests (tests/tidalworld.test.ts), not by these runs; a player who joins a sunward and a nightward outpost should do better.
- One run lost its ground population around sol 1400 after the ark's tanks ran dry at sol 1090.

## 葛瑞文 f (high-gravity super-Earth), 2026-12-19

`npm run balance -- 10 3000 docs/balance/superearth-land-early-hibernation land-early super-earth` and, for contrast, `npm run balance -- 6 1500 docs/balance/superearth-fuel-first-hibernation fuel-first super-earth`.

| Strategy | selfOutpost | born | town | electronics | standing | liftoff (突破重力井) | wiped |
|---|---|---|---|---|---|---|---|
| land-early-hibernation (10 × 3000) | 10/10 · 152 | 10/10 · 241 | 10/10 · 9 | 10/10 · 15 | 10/10 · 833 | 10/10 · 1098 | 0/10 |
| fuel-first-hibernation (6 × 1500) | 5/6 · 345 | — | — | — | — | — | 6/6 (median sol 170) |

**What it shows**

- Staying in orbit doesn't work here, as intended. With lander tanks holding hydrogen (384 t) and each round trip costing 65–90 t, the orbit-support player runs dry after 4–5 trips (median sol 37); every first outpost dies (median sol 170) with ~1,000 sleepers still aboard. A real player would then land the ark; `land-early` does it at once.
- Landing at once works: the ark comes down at sol 0–1 with all 1,012 people, the sleepers stay in their pods on the reactor and are woken as beds, air and food allow (all awake by ~sol 70). The landed ark is a town from the start (Lv4 at sol 9, clean room at sol 15), so the early milestones come fast; the slow part is growing outward and building the launch complex.
- The colony's own rocket reaches orbit in 10/10 runs, median sol 1098 (about 3.8 Earth years): launch complex finished around sol 690, then the hydrogen (1,200 t, electrolysis plants at 300 kW for 0.25 t/sol each). Comparable to the second ark elsewhere (Arden 1594, Talis 920, Seran 1161, Lowen 1193).
- The auto-player sends a pioneer team of 8 every 60 sols (to 8 outposts), joins each to the ark base by convoy route and plans its advice there. The pioneer outposts stay small (Lv1–2): metal for them competes with the launch complex. About 80 deaths per run, half of them overcrowding at the ark base as children grow up faster than it plans habitats, the rest illness at the small outposts. Ground population holds near 1,000.

## 2026-12-23: planet crises (Arden, yard-max, 6 seeds × 1500 sols)

`autoplay(seed, { crisis: 'off' | 'ignore' | 'prepare' })`. Four crises per run.

| | no crises | ignored | prepared |
|---|---|---|---|
| People lost during crises, all runs | — | 126 (1 crisis took 44) | 13 |
| Breakdowns during crises, all runs | — | 1,313 | 387 |
| Outposts wiped out | 0 of 6 | 0 of 6 | 0 of 6 |
| Second ark by sol 1500 | 1 of 6 | 1 of 6 | 2 of 6 |

- The first crisis alone (3 seeds on each of the 5 worlds) costs about 3 people per run when ignored, about 1 when prepared.
- **Dead end fixed**: an outpost whose workshop broke with no spare parts left could never repair anything again, however much metal it had (one run in six died out this way even without crises; crises made it worse). People now make replacements by hand from metal, slowly (`HAND_REPAIR` in `game.ts`).

## 2026-12-23: everyday weather (yard-max; land-early on Graven; 6 seeds each)

Before = `feat/v1-playable`, after = with everyday weather. Runs of 1500 sols on Arden, 1200 on Lowen.

| | first self-sufficient outpost | clean room | second ark | wiped out |
|---|---|---|---|---|
| Arden, before | 6/6 · 183 | 5/6 · 66 | 4/6 · 1153 | 1/6 |
| Arden, after | 6/6 · 283 | 6/6 · 80 | 3/6 · 1225 | 1/6 |
| Lowen, before | 4/6 · 279 | 6/6 · 143 | 2/6 · 1158 | 0/6 |
| Lowen, after | 6/6 · 231 | 6/6 · 421 | 0/6 | 0/6 |

- Talis, Seran and Graven were run before the final tuning only: no wipe-outs, and milestones within a few seeds of the old ones.
- Average multipliers over a year are 0.97–1.05 on every world, but losses on a bad day were not made good on a fine one, and one dull afternoon restarted the 30-sol self-sufficiency count. Outposts now have batteries for half of an ordinary dip (`BATTERY_SHARE`), and that milestone judges power by an average day.
- Six seeds can't tell 0/6 from 2/6 on Lowen; expect its second ark to come somewhat later than before.

## 2026-12-25: difficulty ratings of the six worlds

The destination pickers show a rating per world: `difficulty` in each planet file (words in `src/data/difficulty.ts`). They are judgements, made from the runs below and from what the auto-player can't do; change the numbers in the planet file when the balance moves.

`npm run balance -- 10 900 <out> fuel-first <planet>` on `feat/v1-playable` at 4bc4d4a (after PR 66, before the research directions of PR 68), default ark:

| | lost its ground population | deaths per run | people on the ground at the end, median | first self-sufficient outpost | ark tanks ran dry | empty round trips in the full tanks |
|---|---|---|---|---|---|---|
| 米倫 g | 0/10 | 13 | 458 | 10/10 · 145 | 2/10 | 194 |
| 瑟蘭 d | 0/10 | 13 | 323 | 10/10 · 209 | 0/10 | 260 |
| 塔利斯 c | 0/10 | 5 | 306 | 9/10 · 213 | 3/10 | 96 |
| 阿登 b | 1/10 | 10 | 231 | 10/10 · 242 | 5/10 | 70 |
| 洛溫 e | 0/10 | 6 | 243 | 10/10 · 163 | 4/10 | 71 |
| 葛瑞文 f | 10/10 | 8 | 0 | 9/10 · 366 | 7/10 | 6 |

- 米倫 g **1**: the most people and the earliest self-sufficient outpost. Its late game (second ark) has not been measured.
- 阿登 b, 塔利斯 c, 瑟蘭 d **2**: ten seeds can't tell them apart; what is hard differs, which the four factors show.
- 洛溫 e **3**: as easy to start as the others, but the second ark came least often there in the older runs above (3/10, later 0/6), and it needs convoy routes and power lines, which the auto-player never builds, so those runs make its late game look somewhat worse than it is. The rating rests on that extra work, not on the runs alone.
- 葛瑞文 f **2**: the row above is the wrong way to play it (staying in orbit). With `land-early`, 10 seeds × 900 sols: no colony lost, nearly everyone awake by about sol 100 (three bases then, the landed ark included), median 1,005 people on the ground at the end, first self-sufficient outpost 10/10 · median sol 118; deaths 1–17 in nine runs and 578 in one (BAL007). Jeff's own play agrees. Not 1, because everything hangs on one decision that can't be undone; the note beside the rating leads with it.
- **4** is kept for harsher worlds to come (Venus-like, global ocean); none of the six has it.
- The factors are read off the planet's rules; only 往返軌道 follows a number, the last column (checked in `tests/difficulty.test.ts`).

Checked again the same day with PR 68 merged (research directions, long-storm warning), same seeds and sols, 葛瑞文 f with `land-early`. The grades stand:

| | lost its ground population | deaths per run | people on the ground at the end, median | first self-sufficient outpost |
|---|---|---|---|---|
| 米倫 g | 0/10 | 10 | 470 | 10/10 · 154 |
| 瑟蘭 d | 0/10 | 12 | 401 | 10/10 · 176 |
| 塔利斯 c | 0/10 | 5 | 346 | 9/10 · 206 |
| 阿登 b | 1/10 | 8 | 267 | 10/10 · 210 |
| 洛溫 e | 0/10 | 4 | 302 | 10/10 · 171 |
| 葛瑞文 f (`land-early`) | 0/10 | 6 | 1009 | 10/10 · 118 |

## 2026-12-25: 奈琳 h, the global ocean (meant to be 極難)

Measured with the research directions and the fix to suggested deliveries (commit e0769bb). `fuel-first`, 12 seeds × 700 sols, average ground population:

| | sol 200 | sol 400 | sol 700 |
|---|---|---|---|
| 奈琳 h | 45 | 55 | 106 |
| 阿登 b | 113 | 159 | 214 |
| 洛溫 e | 81 | 154 | 242 |

- What holds it back is materials: every facility needs deck first, and decks, beds and floats all come out of the same polymers. Few people die (5.6 per run); it grows slowly rather than killing.
- `sea-city` (new strategy: robots first, then four more outposts on open, warm, slow water, joined by sea lanes), 8 seeds × 2000 sols: 109–561 people at the end, 5 outposts in 5 of 8, the floating city (4 floating outposts, 400 people, 60 self-sufficient sols) in 1 of 8, at sol 875. It can be done, but plain rules seldom get there.
- With polymers at 0.08 t/sol instead of 0.1, 2 of 8 `sea-city` runs died out: the first outpost ran out of metal and lander fuel together and never recovered. Don't go lower.
- The auto-player hardly ever drifts: it always keeps power in hand. The drifting rules are covered by tests/oceanworld.test.ts, not by these runs.

### The same day, with waves that reach the decks (src/sim/waves.ts)

巨浪季 now brings single waves of 30 to 40 m. The auto-player reinforces, shelters where a wave may cost lives, and once 巨浪預報 is researched shelters only in the spans the AGI warns of. `fuel-first`, 12 seeds × 700 sols (two seasons):

| | ground, sol 200 | sol 400 | sol 700 | deaths per run | of them by waves |
|---|---|---|---|---|---|
| prepares | 48 | 66 | 142 | 6 | 1.1 |
| ignores the crisis (`crisis: 'ignore'`) | | | 122 | 21 | 3.5 |

- Most sites stand in calm water (usual sea under 2 m), where a crest of the swell reaches the deck now and then by 1 to 3 m. An outpost of 130 people caught working lost 5 to one 35 m wave. Rougher regions get the 40 m ones.
- `sea-city`, 8 seeds × 2000 sols: the floating city in 2 of 8 (sol 933 and 1003), 0–655 people at the end, two runs died out around sol 1930. Sheltering through the whole season instead (before 巨浪預報): 4 of 8, one died out. With 8 runs and re-rolled weather these don't differ from each other or from the 1 of 8 above.
- The run that was traced (BAL004) died of an empty ark: no methalox from sol 1027 and no parts anywhere, so power plants stayed broken through the third and fourth season. Waves broke two or three facilities in it; they did not decide it. Nothing was loosened.
