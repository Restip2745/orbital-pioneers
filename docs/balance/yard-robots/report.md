# Balance run

20 seeds × 3000 sols, auto-player strategy `yard-robots` (src/sim/autoplayer.ts). 2026-12-18, 452 s.

## Milestones

| Milestone | Reached | Median sol | Fastest | Slowest |
|---|---|---|---|---|
| 第一座前哨 (`outpost`) | 100% | 3 | 3 | 3 |
| 第一個自給哨站 (`selfOutpost`) | 95% | 177 | 66 | 339 |
| 星球上的第一個孩子 (`born`) | 85% | 1138 | 558 | 2688 |
| 第一座殖民鎮 (`town`) | 95% | 33 | 27 | 111 |
| 地面電子自主 (`electronics`) | 90% | 65 | 31 | 1463 |
| 殖民地自立 (`standing`) | 20% | 2744 | 2387 | 2810 |
| 軌道船塢 (`shipyard`) | 100% | 117 | 117 | 118 |
| 第二艘方舟 (`ark2`) | 70% | 1324 | 959 | 2231 |
| 方舟落地 (`arkLanded`) | 0% | — | — | — |

## Survival

- Ground population wiped out at some point: 10% (median sol 1342)
- Ground population at the end (median): 165; humans alive incl. ship and stasis: 993
- Outposts at the end (median): 1; ark methalox left (median): 576 t
- Events answered per run (median): 205; supply requests sent / delayed (median): 92 / 803

## Ark fuel (methalox)

- Tanks ran dry (< 50 t) in 0% of runs
- First landing pad / Sabatier plant finished (median sol): 6 / 8
- Brought back up from the ground per run (median): 830 t

| Spent on | t per run (mean) | Trips per run (mean) |
|---|---|---|
| advice: build | 599 | 13.3 |
| advice: people | 527 | 15.8 |
| request: build | 449 | 10.3 |
| fuel run | 362 | 100.5 |
| advice: life | 199 | 4.3 |
| robots | 171 | 3.4 |
| request: people | 149 | 4.0 |
| outpost | 59 | 1.3 |
| fuel plant kit | 48 | 1.0 |
| electronics | 38 | 1.1 |
| request: life | 36 | 0.8 |
| advice: robots | 29 | 0.7 |
| request: robots | 13 | 0.3 |
| uplift | 3 | 0.9 |
| probe | 0 | 3.0 |

## Second ark

- Yard progress at the end (median): 100%; finished in 70% of runs
- Delivered per run (median): ark hold 460 t, landers 0 t, launch pad / mass driver 2743 t
- An outpost reached LV2 in 100% of runs, median sol 8
- An outpost reached LV3 in 100% of runs, median sol 30
- An outpost reached LV4 in 95% of runs, median sol 33

| Segment | Started | Median sol | Finished | Median sol |
|---|---|---|---|---|
| keel | 85% | 833 | 85% | 905 |
| shield | 80% | 852 | 80% | 900 |
| reactor | 80% | 972 | 80% | 1032 |
| engine | 80% | 1173 | 80% | 1245 |
| habitat | 75% | 1008 | 75% | 1080 |
| propellant | 70% | 1288 | 70% | 1324 |

Still missing at the end (runs): metals 4, parts 3, water 5, polymers 3, electronics 3

## Deaths by cause (all runs)

| Cause | Deaths | Share |
|---|---|---|
| 缺氧 | 168 | 50% |
| 在「新曙光」病逝 | 61 | 18% |
| 居住艙嚴重超收，沒有加壓床位 | 38 | 11% |
| 電力不足，生命維持失效 | 26 | 8% |
| 在「遠望」病逝 | 19 | 6% |
| 缺水 | 14 | 4% |
| 在搶修覆土屏蔽時發生意外 | 7 | 2% |
| 在搶修太陽能陣列時發生意外 | 2 | 1% |
| 在搶修礦場與冶煉爐時發生意外 | 1 | 0% |

## Population over time (median of runs)

| Sol | Ground | Humans | Outposts |
|---|---|---|---|
| 0 | 0 | 1012 | 0 |
| 100 | 68 | 1010 | 1 |
| 200 | 68 | 999 | 1 |
| 300 | 72 | 999 | 1 |
| 400 | 74 | 998 | 1 |
| 500 | 73 | 997 | 1 |
| 600 | 73 | 997 | 1 |
| 700 | 74 | 994 | 1 |
| 800 | 74 | 994 | 1 |
| 900 | 73 | 995 | 1 |
| 1000 | 79 | 995 | 1 |
| 1100 | 73 | 994 | 1 |
| 1200 | 73 | 994 | 1 |
| 1300 | 74 | 995 | 1 |
| 1400 | 75 | 995 | 1 |
| 1500 | 75 | 994 | 1 |
| 1600 | 75 | 994 | 1 |
| 1700 | 76 | 994 | 1 |
| 1800 | 76 | 994 | 1 |
| 1900 | 86 | 994 | 1 |
| 2000 | 92 | 994 | 1 |
| 2100 | 98 | 993 | 1 |
| 2200 | 98 | 993 | 1 |
| 2300 | 116 | 993 | 1 |
| 2400 | 122 | 992 | 1 |
| 2500 | 123 | 993 | 1 |
| 2600 | 139 | 992 | 1 |
| 2700 | 139 | 992 | 1 |
| 2800 | 146 | 993 | 1 |
| 2900 | 158 | 992 | 1 |
| 3000 | 165 | 993 | 1 |
