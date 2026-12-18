# Balance run

10 seeds × 3000 sols, auto-player strategy `yard-max` (src/sim/autoplayer.ts), planet `methane-sea`. 2026-12-18, 714 s.

## Milestones

| Milestone | Reached | Median sol | Fastest | Slowest |
|---|---|---|---|---|
| 第一座前哨 (`outpost`) | 100% | 3 | 3 | 3 |
| 第一個自給哨站 (`selfOutpost`) | 70% | 331 | 218 | 2052 |
| 星球上的第一個孩子 (`born`) | 50% | 881 | 770 | 1266 |
| 第一座殖民鎮 (`town`) | 100% | 40 | 24 | 51 |
| 地面電子自主 (`electronics`) | 80% | 58 | 42 | 427 |
| 殖民地自立 (`standing`) | 50% | 2394 | 2389 | 2423 |
| 軌道船塢 (`shipyard`) | 100% | 117 | 117 | 117 |
| 第二艘方舟 (`ark2`) | 60% | 1161 | 1044 | 1737 |
| 方舟落地 (`arkLanded`) | 0% | — | — | — |

## Methane-sea world

| First finished | Reached | Median sol |
|---|---|---|
| 甲烷燃料廠 (`sabatier`) | 100% | 7 |
| 甲烷水力站 (`hydro`) | 80% | 11 |
| 風力機 (`wind`) | 20% | 9 |
| 小型核分裂堆 (`reactor`) | 100% | 7 |
| 化工廠 (`chem`) | 100% | 18 |

## Survival

- Ground population wiped out at some point: 10% (median sol 2062)
- Ground population at the end (median): 520; humans alive incl. ship and stasis: 964
- Outposts at the end (median): 2; ark methalox left (median): 1605 t
- Events answered per run (median): 354; supply requests sent / delayed (median): 80 / 695

## Ark fuel (methalox)

- Tanks ran dry (< 50 t) in 0% of runs
- First landing pad / Sabatier plant finished (median sol): 6 / 7
- Brought back up from the ground per run (median): 1261 t

| Spent on | t per run (mean) | Trips per run (mean) |
|---|---|---|
| advice: build | 824 | 105.8 |
| uplift | 410 | 135.1 |
| request: build | 391 | 56.4 |
| advice: life | 149 | 17.8 |
| advice: people | 56 | 37.2 |
| request: life | 37 | 4.3 |
| robots | 32 | 3.6 |
| advice: robots | 24 | 2.7 |
| outpost | 23 | 2.2 |
| request: people | 18 | 5.5 |
| fuel run | 13 | 47.9 |
| fuel plant kit | 10 | 1.0 |
| request: robots | 6 | 1.0 |
| electronics | 0 | 0.4 |
| probe | 0 | 3.0 |

## Second ark

- Yard progress at the end (median): 100%; finished in 60% of runs
- Delivered per run (median): ark hold 1862 t, landers 2380 t, launch pad / mass driver 1168 t
- An outpost reached LV2 in 100% of runs, median sol 7
- An outpost reached LV3 in 100% of runs, median sol 20
- An outpost reached LV4 in 100% of runs, median sol 40

| Segment | Started | Median sol | Finished | Median sol |
|---|---|---|---|---|
| keel | 70% | 699 | 70% | 771 |
| shield | 70% | 771 | 70% | 819 |
| reactor | 70% | 863 | 70% | 923 |
| engine | 70% | 1060 | 70% | 1132 |
| habitat | 70% | 1025 | 70% | 1097 |
| propellant | 60% | 1125 | 60% | 1161 |

Still missing at the end (runs): metals 3, parts 3, water 4, polymers 3, electronics 3

## Deaths by cause (all runs)

| Cause | Deaths | Share |
|---|---|---|
| 缺氧 | 67 | 26% |
| 斷糧 | 52 | 20% |
| 在「遠望」病逝 | 40 | 15% |
| 居住艙嚴重超收，沒有加壓床位 | 40 | 15% |
| 在「新曙光」病逝 | 24 | 9% |
| 缺水 | 16 | 6% |
| 在「赤岩」病逝 | 10 | 4% |
| 在搶修甲烷水力站時發生意外 | 5 | 2% |
| 在搶修風力機時發生意外 | 2 | 1% |
| 在搶修冰岩採掘機時發生意外 | 2 | 1% |
| 在搶修太陽能陣列時發生意外 | 2 | 1% |
| 在搶修登陸墊時發生意外 | 2 | 1% |

## Population over time (median of runs)

| Sol | Ground | Humans | Outposts |
|---|---|---|---|
| 0 | 0 | 1012 | 0 |
| 100 | 76 | 1010 | 2 |
| 200 | 75 | 997 | 2 |
| 300 | 75 | 996 | 2 |
| 400 | 92 | 993 | 2 |
| 500 | 105 | 991 | 2 |
| 600 | 110 | 990 | 2 |
| 700 | 134 | 989 | 2 |
| 800 | 158 | 990 | 2 |
| 900 | 188 | 991 | 2 |
| 1000 | 198 | 991 | 2 |
| 1100 | 198 | 991 | 2 |
| 1200 | 198 | 989 | 2 |
| 1300 | 198 | 986 | 2 |
| 1400 | 196 | 983 | 2 |
| 1500 | 196 | 983 | 2 |
| 1600 | 198 | 983 | 2 |
| 1700 | 197 | 980 | 2 |
| 1800 | 197 | 979 | 2 |
| 1900 | 198 | 979 | 2 |
| 2000 | 197 | 981 | 2 |
| 2100 | 198 | 981 | 2 |
| 2200 | 198 | 982 | 2 |
| 2300 | 198 | 983 | 2 |
| 2400 | 243 | 981 | 2 |
| 2500 | 440 | 973 | 2 |
| 2600 | 519 | 969 | 2 |
| 2700 | 519 | 971 | 2 |
| 2800 | 519 | 973 | 2 |
| 2900 | 520 | 965 | 2 |
| 3000 | 520 | 964 | 2 |
