# Balance run

20 seeds × 3000 sols, auto-player strategy `yard-early` (src/sim/autoplayer.ts). 2026-12-18, 413 s.

## Milestones

| Milestone | Reached | Median sol | Fastest | Slowest |
|---|---|---|---|---|
| 第一座前哨 (`outpost`) | 100% | 3 | 3 | 3 |
| 第一個自給哨站 (`selfOutpost`) | 95% | 208 | 90 | 625 |
| 星球上的第一個孩子 (`born`) | 0% | — | — | — |
| 第一座殖民鎮 (`town`) | 95% | 106 | 35 | 2357 |
| 地面電子自主 (`electronics`) | 60% | 221 | 44 | 1558 |
| 殖民地自立 (`standing`) | 0% | — | — | — |
| 軌道船塢 (`shipyard`) | 100% | 110 | 110 | 110 |
| 第二艘方舟 (`ark2`) | 10% | 2095 | 1418 | 2771 |
| 方舟落地 (`arkLanded`) | 0% | — | — | — |

## Survival

- Ground population wiped out at some point: 0%
- Ground population at the end (median): 67; humans alive incl. ship and stasis: 975
- Outposts at the end (median): 2; ark methalox left (median): 566 t
- Events answered per run (median): 380; supply requests sent / delayed (median): 110 / 658

## Ark fuel (methalox)

- Tanks ran dry (< 50 t) in 15% of runs, median sol 199
- First landing pad / Sabatier plant finished (median sol): 6 / 10
- Brought back up from the ground per run (median): 962 t

| Spent on | t per run (mean) | Trips per run (mean) |
|---|---|---|
| request: build | 596 | 14.8 |
| advice: build | 499 | 12.3 |
| advice: life | 425 | 11.8 |
| fuel run | 361 | 99.7 |
| advice: people | 278 | 9.8 |
| advice: robots | 157 | 3.5 |
| outpost | 100 | 2.1 |
| request: life | 80 | 2.1 |
| request: people | 62 | 2.3 |
| electronics | 50 | 1.9 |
| fuel plant kit | 48 | 1.0 |
| request: robots | 17 | 0.3 |
| uplift | 12 | 3.9 |
| probe | 0 | 3.0 |

## Second ark

- Yard progress at the end (median): 0%; finished in 10% of runs
- Delivered per run (median): ark hold 545 t, landers 0 t, launch pad / mass driver 588 t
- An outpost reached LV2 in 100% of runs, median sol 10
- An outpost reached LV3 in 95% of runs, median sol 87
- An outpost reached LV4 in 95% of runs, median sol 106

| Segment | Started | Median sol | Finished | Median sol |
|---|---|---|---|---|
| keel | 35% | 2123 | 35% | 2195 |
| shield | 30% | 1976 | 30% | 2024 |
| reactor | 20% | 1731 | 15% | 1053 |
| engine | 10% | 1240 | 10% | 1312 |
| habitat | 15% | 2243 | 15% | 2315 |
| propellant | 10% | 1312 | 10% | 1348 |

Still missing at the end (runs): metals 12, parts 18, water 15, polymers 14, electronics 10

## Deaths by cause (all runs)

| Cause | Deaths | Share |
|---|---|---|
| 缺氧 | 507 | 47% |
| 斷糧 | 248 | 23% |
| 電力不足，生命維持失效 | 83 | 8% |
| 在「新曙光」病逝 | 81 | 7% |
| 在「遠望」病逝 | 52 | 5% |
| 居住艙嚴重超收，沒有加壓床位 | 43 | 4% |
| 在「赤岩」病逝 | 27 | 2% |
| 缺水 | 16 | 1% |
| 在搶修太陽能陣列時發生意外 | 12 | 1% |
| 在搶修覆土屏蔽時發生意外 | 6 | 1% |
| 在搶修大氣處理機時發生意外 | 2 | 0% |
| 在搶修冰層開採機時發生意外 | 2 | 0% |
| 方舟存糧耗盡 | 2 | 0% |
| 在搶修登陸墊時發生意外 | 1 | 0% |
| 在搶修化工廠時發生意外 | 1 | 0% |
| 在搶修小型核分裂堆時發生意外 | 1 | 0% |
| 在搶修Sabatier 燃料廠時發生意外 | 1 | 0% |
| 在搶修礦場與冶煉爐時發生意外 | 1 | 0% |
| 在搶修加壓溫室時發生意外 | 1 | 0% |

## Population over time (median of runs)

| Sol | Ground | Humans | Outposts |
|---|---|---|---|
| 0 | 0 | 1012 | 0 |
| 100 | 22 | 1011 | 2 |
| 200 | 51 | 999 | 2 |
| 300 | 53 | 998 | 2 |
| 400 | 56 | 997 | 2 |
| 500 | 59 | 996 | 2 |
| 600 | 62 | 995 | 2 |
| 700 | 61 | 994 | 2 |
| 800 | 61 | 993 | 2 |
| 900 | 60 | 993 | 2 |
| 1000 | 59 | 993 | 2 |
| 1100 | 59 | 993 | 2 |
| 1200 | 59 | 992 | 2 |
| 1300 | 63 | 989 | 2 |
| 1400 | 62 | 987 | 2 |
| 1500 | 65 | 986 | 2 |
| 1600 | 64 | 986 | 2 |
| 1700 | 64 | 986 | 2 |
| 1800 | 63 | 985 | 2 |
| 1900 | 62 | 983 | 2 |
| 2000 | 65 | 982 | 2 |
| 2100 | 65 | 982 | 2 |
| 2200 | 70 | 980 | 2 |
| 2300 | 69 | 980 | 2 |
| 2400 | 64 | 980 | 2 |
| 2500 | 64 | 978 | 2 |
| 2600 | 70 | 976 | 2 |
| 2700 | 68 | 975 | 2 |
| 2800 | 68 | 975 | 2 |
| 2900 | 67 | 975 | 2 |
| 3000 | 67 | 975 | 2 |
