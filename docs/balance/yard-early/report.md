# Balance run

20 seeds × 3000 sols, auto-player strategy `yard-early` (src/sim/autoplayer.ts). 2026-12-18, 471 s.

## Milestones

| Milestone | Reached | Median sol | Fastest | Slowest |
|---|---|---|---|---|
| 第一座前哨 (`outpost`) | 100% | 3 | 3 | 3 |
| 第一個自給哨站 (`selfOutpost`) | 100% | 233 | 90 | 570 |
| 星球上的第一個孩子 (`born`) | 0% | — | — | — |
| 第一座殖民鎮 (`town`) | 95% | 105 | 34 | 2357 |
| 地面電子自主 (`electronics`) | 70% | 344 | 44 | 2544 |
| 殖民地自立 (`standing`) | 0% | — | — | — |
| 軌道船塢 (`shipyard`) | 100% | 110 | 110 | 110 |
| 第二艘方舟 (`ark2`) | 30% | 1653 | 1320 | 2386 |
| 方舟落地 (`arkLanded`) | 0% | — | — | — |

## Survival

- Ground population wiped out at some point: 0%
- Ground population at the end (median): 97; humans alive incl. ship and stasis: 978
- Outposts at the end (median): 2; ark methalox left (median): 579 t
- Events answered per run (median): 398; supply requests sent / delayed (median): 125 / 806

## Ark fuel (methalox)

- Tanks ran dry (< 50 t) in 5% of runs, median sol 463
- First landing pad / Sabatier plant finished (median sol): 6 / 10
- Brought back up from the ground per run (median): 1003 t

| Spent on | t per run (mean) | Trips per run (mean) |
|---|---|---|
| request: build | 630 | 15.8 |
| advice: build | 470 | 11.7 |
| advice: people | 431 | 16.0 |
| fuel run | 428 | 120.2 |
| advice: life | 346 | 9.1 |
| advice: robots | 153 | 3.4 |
| request: people | 106 | 3.5 |
| outpost | 103 | 2.2 |
| request: life | 62 | 1.6 |
| fuel plant kit | 48 | 1.0 |
| electronics | 45 | 1.8 |
| request: robots | 20 | 0.4 |
| uplift | 13 | 4.0 |
| probe | 0 | 3.0 |

## Second ark

- Yard progress at the end (median): 34%; finished in 30% of runs
- Delivered per run (median): ark hold 545 t, landers 6 t, launch pad / mass driver 1443 t
- An outpost reached LV2 in 100% of runs, median sol 10
- An outpost reached LV3 in 95% of runs, median sol 87
- An outpost reached LV4 in 95% of runs, median sol 105

| Segment | Started | Median sol | Finished | Median sol |
|---|---|---|---|---|
| keel | 60% | 1773 | 60% | 1845 |
| shield | 40% | 1454 | 40% | 1502 |
| reactor | 50% | 1869 | 45% | 1711 |
| engine | 40% | 1711 | 40% | 1783 |
| habitat | 35% | 1289 | 35% | 1361 |
| propellant | 30% | 1617 | 30% | 1653 |

Still missing at the end (runs): water 12, parts 11, metals 8, polymers 8, electronics 8

## Deaths by cause (all runs)

| Cause | Deaths | Share |
|---|---|---|
| 缺氧 | 880 | 78% |
| 在「新曙光」病逝 | 72 | 6% |
| 在「遠望」病逝 | 64 | 6% |
| 電力不足，生命維持失效 | 29 | 3% |
| 居住艙嚴重超收，沒有加壓床位 | 27 | 2% |
| 在「赤岩」病逝 | 22 | 2% |
| 在搶修覆土屏蔽時發生意外 | 10 | 1% |
| 缺水 | 8 | 1% |
| 在搶修太陽能陣列時發生意外 | 5 | 0% |
| 在搶修居住艙時發生意外 | 3 | 0% |
| 在搶修登陸墊時發生意外 | 2 | 0% |
| 方舟存糧耗盡 | 2 | 0% |
| 在搶修化工廠時發生意外 | 1 | 0% |
| 在搶修冰層開採機時發生意外 | 1 | 0% |
| 在搶修製造廠時發生意外 | 1 | 0% |
| 在搶修礦場與冶煉爐時發生意外 | 1 | 0% |

## Population over time (median of runs)

| Sol | Ground | Humans | Outposts |
|---|---|---|---|
| 0 | 0 | 1012 | 0 |
| 100 | 22 | 1011 | 2 |
| 200 | 52 | 999 | 2 |
| 300 | 54 | 998 | 2 |
| 400 | 56 | 996 | 2 |
| 500 | 59 | 996 | 2 |
| 600 | 59 | 995 | 2 |
| 700 | 62 | 994 | 2 |
| 800 | 68 | 994 | 2 |
| 900 | 68 | 993 | 2 |
| 1000 | 68 | 993 | 2 |
| 1100 | 71 | 991 | 2 |
| 1200 | 71 | 990 | 2 |
| 1300 | 83 | 988 | 2 |
| 1400 | 83 | 988 | 2 |
| 1500 | 83 | 988 | 2 |
| 1600 | 83 | 988 | 2 |
| 1700 | 96 | 988 | 2 |
| 1800 | 96 | 986 | 2 |
| 1900 | 98 | 984 | 2 |
| 2000 | 98 | 984 | 2 |
| 2100 | 107 | 984 | 2 |
| 2200 | 107 | 983 | 2 |
| 2300 | 106 | 983 | 2 |
| 2400 | 105 | 981 | 2 |
| 2500 | 87 | 980 | 2 |
| 2600 | 90 | 980 | 2 |
| 2700 | 69 | 980 | 2 |
| 2800 | 88 | 978 | 2 |
| 2900 | 95 | 978 | 2 |
| 3000 | 97 | 978 | 2 |
