# Balance run

20 seeds × 3000 sols, auto-player strategy `yard-late` (src/sim/autoplayer.ts). 2026-12-18, 468 s.

## Milestones

| Milestone | Reached | Median sol | Fastest | Slowest |
|---|---|---|---|---|
| 第一座前哨 (`outpost`) | 100% | 3 | 3 | 3 |
| 第一個自給哨站 (`selfOutpost`) | 100% | 229 | 90 | 1256 |
| 星球上的第一個孩子 (`born`) | 0% | — | — | — |
| 第一座殖民鎮 (`town`) | 70% | 78 | 37 | 933 |
| 地面電子自主 (`electronics`) | 55% | 240 | 44 | 1249 |
| 殖民地自立 (`standing`) | 0% | — | — | — |
| 軌道船塢 (`shipyard`) | 75% | 146 | 119 | 1016 |
| 第二艘方舟 (`ark2`) | 25% | 1386 | 1116 | 2101 |
| 方舟落地 (`arkLanded`) | 0% | — | — | — |

## Survival

- Ground population wiped out at some point: 10% (median sol 1685)
- Ground population at the end (median): 68; humans alive incl. ship and stasis: 978
- Outposts at the end (median): 2; ark methalox left (median): 234 t
- Events answered per run (median): 403; supply requests sent / delayed (median): 65 / 690

## Ark fuel (methalox)

- Tanks ran dry (< 50 t) in 50% of runs, median sol 766
- First landing pad / Sabatier plant finished (median sol): 6 / 10
- Brought back up from the ground per run (median): 569 t

| Spent on | t per run (mean) | Trips per run (mean) |
|---|---|---|
| request: build | 694 | 18.0 |
| advice: life | 457 | 13.1 |
| advice: build | 439 | 10.8 |
| fuel run | 387 | 113.5 |
| advice: people | 384 | 13.3 |
| advice: robots | 145 | 3.1 |
| outpost | 103 | 2.2 |
| request: people | 88 | 2.8 |
| request: life | 83 | 2.3 |
| fuel plant kit | 48 | 1.0 |
| electronics | 36 | 1.5 |
| request: robots | 12 | 0.3 |
| uplift | 1 | 0.4 |
| probe | 0 | 3.0 |

## Second ark

- Yard progress at the end (median): 0%; finished in 25% of runs
- Delivered per run (median): ark hold 276 t, landers 0 t, launch pad / mass driver 0 t
- An outpost reached LV2 in 100% of runs, median sol 10
- An outpost reached LV3 in 80% of runs, median sol 72
- An outpost reached LV4 in 70% of runs, median sol 78

| Segment | Started | Median sol | Finished | Median sol |
|---|---|---|---|---|
| keel | 40% | 864 | 40% | 936 |
| shield | 40% | 936 | 40% | 984 |
| reactor | 35% | 1029 | 35% | 1089 |
| engine | 30% | 1236 | 25% | 1265 |
| habitat | 40% | 1152 | 40% | 1224 |
| propellant | 25% | 1350 | 25% | 1386 |

Still missing at the end (runs): shipyard 5, parts 9, metals 6, water 8, polymers 6, electronics 6

## Deaths by cause (all runs)

| Cause | Deaths | Share |
|---|---|---|
| 缺氧 | 253 | 32% |
| 電力不足，生命維持失效 | 214 | 27% |
| 在「新曙光」病逝 | 81 | 10% |
| 在「遠望」病逝 | 74 | 9% |
| 缺水 | 57 | 7% |
| 斷糧 | 49 | 6% |
| 在「赤岩」病逝 | 25 | 3% |
| 方舟存糧耗盡 | 12 | 1% |
| 在搶修覆土屏蔽時發生意外 | 11 | 1% |
| 在搶修太陽能陣列時發生意外 | 10 | 1% |
| 居住艙嚴重超收，沒有加壓床位 | 6 | 1% |
| 在搶修礦場與冶煉爐時發生意外 | 2 | 0% |
| 在搶修化工廠時發生意外 | 2 | 0% |
| 在搶修大氣處理機時發生意外 | 2 | 0% |
| 在搶修登陸墊時發生意外 | 2 | 0% |
| 在搶修小型核分裂堆時發生意外 | 1 | 0% |
| 在搶修冰層開採機時發生意外 | 1 | 0% |
| 在搶修居住艙時發生意外 | 1 | 0% |

## Population over time (median of runs)

| Sol | Ground | Humans | Outposts |
|---|---|---|---|
| 0 | 0 | 1012 | 0 |
| 100 | 22 | 1011 | 2 |
| 200 | 57 | 1001 | 2 |
| 300 | 62 | 1000 | 2 |
| 400 | 63 | 1000 | 2 |
| 500 | 65 | 998 | 2 |
| 600 | 65 | 998 | 2 |
| 700 | 71 | 998 | 2 |
| 800 | 71 | 997 | 2 |
| 900 | 71 | 994 | 2 |
| 1000 | 71 | 993 | 2 |
| 1100 | 64 | 991 | 2 |
| 1200 | 64 | 990 | 2 |
| 1300 | 63 | 990 | 2 |
| 1400 | 63 | 990 | 2 |
| 1500 | 63 | 989 | 2 |
| 1600 | 63 | 987 | 2 |
| 1700 | 66 | 987 | 2 |
| 1800 | 66 | 987 | 2 |
| 1900 | 66 | 986 | 2 |
| 2000 | 66 | 986 | 2 |
| 2100 | 62 | 983 | 2 |
| 2200 | 62 | 982 | 2 |
| 2300 | 62 | 981 | 2 |
| 2400 | 62 | 980 | 2 |
| 2500 | 62 | 980 | 2 |
| 2600 | 68 | 979 | 2 |
| 2700 | 68 | 979 | 2 |
| 2800 | 68 | 979 | 2 |
| 2900 | 68 | 978 | 2 |
| 3000 | 68 | 978 | 2 |
