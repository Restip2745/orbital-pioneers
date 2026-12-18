# Balance run

20 seeds × 3000 sols, auto-player strategy `yard-robots` (src/sim/autoplayer.ts). 2026-12-18, 422 s.

## Milestones

| Milestone | Reached | Median sol | Fastest | Slowest |
|---|---|---|---|---|
| 第一座前哨 (`outpost`) | 100% | 3 | 3 | 3 |
| 第一個自給哨站 (`selfOutpost`) | 100% | 188 | 88 | 1406 |
| 星球上的第一個孩子 (`born`) | 0% | — | — | — |
| 第一座殖民鎮 (`town`) | 95% | 33 | 27 | 111 |
| 地面電子自主 (`electronics`) | 90% | 71 | 31 | 1232 |
| 殖民地自立 (`standing`) | 0% | — | — | — |
| 軌道船塢 (`shipyard`) | 100% | 117 | 117 | 118 |
| 第二艘方舟 (`ark2`) | 65% | 2171 | 1691 | 2986 |
| 方舟落地 (`arkLanded`) | 0% | — | — | — |

## Survival

- Ground population wiped out at some point: 10% (median sol 1431)
- Ground population at the end (median): 139; humans alive incl. ship and stasis: 983
- Outposts at the end (median): 1; ark methalox left (median): 577 t
- Events answered per run (median): 206; supply requests sent / delayed (median): 96 / 834

## Ark fuel (methalox)

- Tanks ran dry (< 50 t) in 5% of runs, median sol 1182
- First landing pad / Sabatier plant finished (median sol): 6 / 8
- Brought back up from the ground per run (median): 824 t

| Spent on | t per run (mean) | Trips per run (mean) |
|---|---|---|
| advice: build | 625 | 14.1 |
| request: build | 458 | 10.2 |
| advice: people | 404 | 12.7 |
| fuel run | 306 | 83.5 |
| advice: life | 203 | 5.0 |
| robots | 170 | 3.4 |
| request: people | 100 | 2.7 |
| outpost | 61 | 1.3 |
| electronics | 49 | 1.7 |
| fuel plant kit | 48 | 1.0 |
| request: life | 36 | 0.9 |
| advice: robots | 34 | 0.8 |
| request: robots | 9 | 0.3 |
| uplift | 3 | 0.9 |
| probe | 0 | 3.0 |

## Second ark

- Yard progress at the end (median): 100%; finished in 65% of runs
- Delivered per run (median): ark hold 459 t, landers 0 t, launch pad / mass driver 2745 t
- An outpost reached LV2 in 100% of runs, median sol 8
- An outpost reached LV3 in 100% of runs, median sol 32
- An outpost reached LV4 in 95% of runs, median sol 33

| Segment | Started | Median sol | Finished | Median sol |
|---|---|---|---|---|
| keel | 75% | 1024 | 75% | 1096 |
| shield | 75% | 1485 | 75% | 1533 |
| reactor | 75% | 1137 | 75% | 1197 |
| engine | 75% | 1365 | 70% | 1435 |
| habitat | 70% | 2189 | 70% | 2261 |
| propellant | 70% | 1449 | 70% | 1485 |

Still missing at the end (runs): metals 3, parts 5, water 5, polymers 6, electronics 2

## Deaths by cause (all runs)

| Cause | Deaths | Share |
|---|---|---|
| 斷糧 | 240 | 56% |
| 在「新曙光」病逝 | 54 | 13% |
| 電力不足，生命維持失效 | 48 | 11% |
| 居住艙嚴重超收，沒有加壓床位 | 36 | 8% |
| 在「遠望」病逝 | 24 | 6% |
| 缺水 | 14 | 3% |
| 在搶修覆土屏蔽時發生意外 | 7 | 2% |
| 在搶修大氣處理機時發生意外 | 1 | 0% |
| 在搶修太陽能陣列時發生意外 | 1 | 0% |
| 在搶修機器人組裝廠時發生意外 | 1 | 0% |
| 在搶修居住艙時發生意外 | 1 | 0% |
| 在搶修Sabatier 燃料廠時發生意外 | 1 | 0% |

## Population over time (median of runs)

| Sol | Ground | Humans | Outposts |
|---|---|---|---|
| 0 | 0 | 1012 | 0 |
| 100 | 68 | 1010 | 1 |
| 200 | 77 | 1000 | 1 |
| 300 | 77 | 999 | 1 |
| 400 | 80 | 998 | 1 |
| 500 | 79 | 997 | 1 |
| 600 | 79 | 996 | 1 |
| 700 | 79 | 995 | 1 |
| 800 | 79 | 994 | 1 |
| 900 | 79 | 994 | 1 |
| 1000 | 79 | 994 | 1 |
| 1100 | 79 | 994 | 1 |
| 1200 | 79 | 994 | 1 |
| 1300 | 78 | 993 | 1 |
| 1400 | 78 | 992 | 1 |
| 1500 | 78 | 992 | 1 |
| 1600 | 79 | 991 | 1 |
| 1700 | 79 | 991 | 1 |
| 1800 | 86 | 990 | 1 |
| 1900 | 86 | 990 | 1 |
| 2000 | 86 | 989 | 1 |
| 2100 | 86 | 988 | 1 |
| 2200 | 86 | 988 | 1 |
| 2300 | 92 | 988 | 1 |
| 2400 | 92 | 987 | 1 |
| 2500 | 98 | 986 | 1 |
| 2600 | 104 | 985 | 1 |
| 2700 | 110 | 985 | 1 |
| 2800 | 122 | 985 | 1 |
| 2900 | 128 | 984 | 1 |
| 3000 | 139 | 983 | 1 |
