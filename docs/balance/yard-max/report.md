# Balance run

20 seeds × 3000 sols, auto-player strategy `yard-max` (src/sim/autoplayer.ts). 2026-12-18, 594 s.

## Milestones

| Milestone | Reached | Median sol | Fastest | Slowest |
|---|---|---|---|---|
| 第一座前哨 (`outpost`) | 100% | 3 | 3 | 3 |
| 第一個自給哨站 (`selfOutpost`) | 95% | 174 | 66 | 414 |
| 星球上的第一個孩子 (`born`) | 75% | 1339 | 919 | 2379 |
| 第一座殖民鎮 (`town`) | 95% | 33 | 27 | 111 |
| 地面電子自主 (`electronics`) | 95% | 67 | 31 | 1382 |
| 殖民地自立 (`standing`) | 50% | 2414 | 2387 | 2575 |
| 軌道船塢 (`shipyard`) | 100% | 117 | 117 | 118 |
| 第二艘方舟 (`ark2`) | 75% | 1594 | 1098 | 2555 |
| 方舟落地 (`arkLanded`) | 0% | — | — | — |

## Survival

- Ground population wiped out at some point: 10% (median sol 1206)
- Ground population at the end (median): 549; humans alive incl. ship and stasis: 972
- Outposts at the end (median): 2; ark methalox left (median): 585 t
- Events answered per run (median): 227; supply requests sent / delayed (median): 179 / 685

## Ark fuel (methalox)

- Tanks ran dry (< 50 t) in 15% of runs, median sol 2392
- First landing pad / Sabatier plant finished (median sol): 6 / 8
- Brought back up from the ground per run (median): 2399 t

| Spent on | t per run (mean) | Trips per run (mean) |
|---|---|---|
| advice: people | 868 | 36.6 |
| advice: build | 608 | 13.6 |
| fuel run | 588 | 156.2 |
| request: build | 468 | 10.8 |
| advice: life | 333 | 8.0 |
| request: people | 184 | 5.9 |
| robots | 159 | 3.2 |
| outpost | 72 | 1.6 |
| request: life | 60 | 1.5 |
| fuel plant kit | 48 | 1.0 |
| electronics | 43 | 1.4 |
| advice: robots | 35 | 0.8 |
| uplift | 17 | 3.0 |
| request: robots | 13 | 0.3 |
| probe | 0 | 3.0 |

## Second ark

- Yard progress at the end (median): 100%; finished in 75% of runs
- Delivered per run (median): ark hold 471 t, landers 0 t, launch pad / mass driver 2729 t
- An outpost reached LV2 in 100% of runs, median sol 8
- An outpost reached LV3 in 100% of runs, median sol 30
- An outpost reached LV4 in 95% of runs, median sol 33

| Segment | Started | Median sol | Finished | Median sol |
|---|---|---|---|---|
| keel | 85% | 706 | 85% | 778 |
| shield | 80% | 778 | 80% | 826 |
| reactor | 85% | 945 | 85% | 1005 |
| engine | 80% | 1010 | 80% | 1082 |
| habitat | 75% | 898 | 75% | 970 |
| propellant | 75% | 1558 | 75% | 1594 |

Still missing at the end (runs): metals 4, parts 3, water 4, polymers 2, electronics 2

## Deaths by cause (all runs)

| Cause | Deaths | Share |
|---|---|---|
| 斷糧 | 89 | 23% |
| 在「新曙光」病逝 | 75 | 20% |
| 電力不足，生命維持失效 | 55 | 14% |
| 居住艙嚴重超收，沒有加壓床位 | 44 | 12% |
| 缺水 | 43 | 11% |
| 在「遠望」病逝 | 36 | 9% |
| 缺氧 | 23 | 6% |
| 在搶修覆土屏蔽時發生意外 | 8 | 2% |
| 在搶修大氣處理機時發生意外 | 2 | 1% |
| 在搶修太陽能陣列時發生意外 | 2 | 1% |
| 在搶修製造廠時發生意外 | 1 | 0% |
| 在搶修居住艙時發生意外 | 1 | 0% |
| 在搶修登陸墊時發生意外 | 1 | 0% |

## Population over time (median of runs)

| Sol | Ground | Humans | Outposts |
|---|---|---|---|
| 0 | 0 | 1012 | 0 |
| 100 | 68 | 1010 | 1 |
| 200 | 68 | 999 | 1 |
| 300 | 68 | 999 | 1 |
| 400 | 68 | 998 | 1 |
| 500 | 68 | 997 | 1 |
| 600 | 79 | 995 | 1 |
| 700 | 79 | 995 | 1 |
| 800 | 86 | 994 | 1 |
| 900 | 86 | 994 | 1 |
| 1000 | 99 | 992 | 1 |
| 1100 | 122 | 992 | 1 |
| 1200 | 134 | 991 | 1 |
| 1300 | 165 | 988 | 1 |
| 1400 | 188 | 989 | 1 |
| 1500 | 213 | 986 | 1 |
| 1600 | 242 | 985 | 1 |
| 1700 | 267 | 985 | 1 |
| 1800 | 279 | 984 | 1 |
| 1900 | 291 | 986 | 1 |
| 2000 | 308 | 986 | 1 |
| 2100 | 321 | 985 | 1 |
| 2200 | 334 | 985 | 1 |
| 2300 | 344 | 985 | 2 |
| 2400 | 452 | 983 | 2 |
| 2500 | 481 | 972 | 2 |
| 2600 | 493 | 972 | 2 |
| 2700 | 506 | 973 | 2 |
| 2800 | 518 | 972 | 2 |
| 2900 | 537 | 972 | 2 |
| 3000 | 549 | 972 | 2 |
