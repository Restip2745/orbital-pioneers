# Balance run

20 seeds × 3000 sols, auto-player strategy `yard-robots` (src/sim/autoplayer.ts). 2026-12-18, 489 s.

## Milestones

| Milestone | Reached | Median sol | Fastest | Slowest |
|---|---|---|---|---|
| 第一座前哨 (`outpost`) | 100% | 3 | 3 | 3 |
| 第一個自給哨站 (`selfOutpost`) | 95% | 177 | 66 | 339 |
| 星球上的第一個孩子 (`born`) | 0% | — | — | — |
| 第一座殖民鎮 (`town`) | 95% | 33 | 27 | 111 |
| 地面電子自主 (`electronics`) | 90% | 65 | 31 | 1463 |
| 殖民地自立 (`standing`) | 0% | — | — | — |
| 軌道船塢 (`shipyard`) | 100% | 117 | 117 | 118 |
| 第二艘方舟 (`ark2`) | 70% | 1318 | 959 | 2231 |
| 方舟落地 (`arkLanded`) | 0% | — | — | — |

## Survival

- Ground population wiped out at some point: 10% (median sol 1342)
- Ground population at the end (median): 158; humans alive incl. ship and stasis: 981
- Outposts at the end (median): 1; ark methalox left (median): 574 t
- Events answered per run (median): 208; supply requests sent / delayed (median): 83 / 806

## Ark fuel (methalox)

- Tanks ran dry (< 50 t) in 0% of runs
- First landing pad / Sabatier plant finished (median sol): 6 / 8
- Brought back up from the ground per run (median): 756 t

| Spent on | t per run (mean) | Trips per run (mean) |
|---|---|---|
| advice: build | 601 | 13.3 |
| advice: people | 520 | 15.7 |
| request: build | 451 | 10.3 |
| fuel run | 357 | 99.2 |
| advice: life | 199 | 4.3 |
| robots | 171 | 3.4 |
| request: people | 137 | 3.6 |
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
| reactor | 85% | 991 | 85% | 1051 |
| engine | 80% | 1209 | 80% | 1281 |
| habitat | 75% | 1008 | 75% | 1080 |
| propellant | 70% | 1282 | 70% | 1318 |

Still missing at the end (runs): metals 4, parts 3, water 5, polymers 3, electronics 3

## Deaths by cause (all runs)

| Cause | Deaths | Share |
|---|---|---|
| 缺氧 | 168 | 52% |
| 在「新曙光」病逝 | 42 | 13% |
| 居住艙嚴重超收，沒有加壓床位 | 38 | 12% |
| 在「遠望」病逝 | 25 | 8% |
| 電力不足，生命維持失效 | 25 | 8% |
| 缺水 | 14 | 4% |
| 在搶修覆土屏蔽時發生意外 | 6 | 2% |
| 在搶修太陽能陣列時發生意外 | 3 | 1% |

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
| 700 | 73 | 995 | 1 |
| 800 | 73 | 994 | 1 |
| 900 | 73 | 994 | 1 |
| 1000 | 73 | 994 | 1 |
| 1100 | 73 | 993 | 1 |
| 1200 | 73 | 993 | 1 |
| 1300 | 73 | 993 | 1 |
| 1400 | 73 | 992 | 1 |
| 1500 | 73 | 992 | 1 |
| 1600 | 72 | 991 | 1 |
| 1700 | 79 | 989 | 1 |
| 1800 | 79 | 988 | 1 |
| 1900 | 80 | 988 | 1 |
| 2000 | 86 | 987 | 1 |
| 2100 | 98 | 987 | 1 |
| 2200 | 98 | 986 | 1 |
| 2300 | 114 | 985 | 1 |
| 2400 | 121 | 985 | 1 |
| 2500 | 133 | 985 | 1 |
| 2600 | 133 | 985 | 1 |
| 2700 | 146 | 983 | 1 |
| 2800 | 146 | 982 | 1 |
| 2900 | 152 | 982 | 1 |
| 3000 | 158 | 981 | 1 |
