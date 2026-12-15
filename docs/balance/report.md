# Balance run

20 seeds × 700 sols, auto-player (src/sim/autoplayer.ts). 2026-12-15, 390 s.

## Milestones

| Milestone | Reached | Median sol | Fastest | Slowest |
|---|---|---|---|---|
| 第一座前哨 (`outpost`) | 100% | 3 | 3 | 3 |
| 第一個自給哨站 (`selfOutpost`) | 55% | 347 | 124 | 686 |
| 星球上的第一個孩子 (`born`) | 0% | — | — | — |
| 第一座殖民鎮 (`town`) | 0% | — | — | — |
| 地面電子自主 (`electronics`) | 0% | — | — | — |
| 殖民地自立 (`standing`) | 0% | — | — | — |
| 軌道船塢 (`shipyard`) | 0% | — | — | — |
| 第二艘方舟 (`ark2`) | 0% | — | — | — |
| 方舟落地 (`arkLanded`) | 0% | — | — | — |

## Survival

- Ground population wiped out at some point: 5% (median sol 611)
- Ground population at the end (median): 87; humans alive incl. ship and stasis: 982
- Outposts at the end (median): 2; ark methalox left (median): 2 t
- Events answered per run (median): 77; supply requests sent / delayed (median): 16 / 1

## Deaths by cause (all runs)

| Cause | Deaths | Share |
|---|---|---|
| 缺氧 | 395 | 51% |
| 居住艙嚴重超收，沒有加壓床位 | 169 | 22% |
| 缺水 | 89 | 11% |
| 斷糧 | 51 | 7% |
| 在「遠望」病逝 | 19 | 2% |
| 電力不足，生命維持失效 | 16 | 2% |
| 在「新曙光」病逝 | 12 | 2% |
| 在搶修覆土屏蔽時發生意外 | 7 | 1% |
| 在搶修Sabatier 燃料廠時發生意外 | 4 | 1% |
| 在搶修太陽能陣列時發生意外 | 3 | 0% |
| 在搶修居住艙時發生意外 | 3 | 0% |
| 在搶修化工廠時發生意外 | 1 | 0% |
| 在搶修機器人組裝廠時發生意外 | 1 | 0% |
| 在搶修登陸墊時發生意外 | 1 | 0% |
| 在搶修大氣處理機時發生意外 | 1 | 0% |
| 在搶修冰層開採機時發生意外 | 1 | 0% |
| 在搶修礦場與冶煉爐時發生意外 | 1 | 0% |

## Population over time (median of runs)

| Sol | Ground | Humans | Outposts |
|---|---|---|---|
| 0 | 0 | 1012 | 0 |
| 100 | 109 | 1007 | 2 |
| 200 | 118 | 1006 | 2 |
| 300 | 112 | 1003 | 2 |
| 400 | 96 | 998 | 2 |
| 500 | 92 | 994 | 2 |
| 600 | 91 | 992 | 2 |
| 700 | 87 | 982 | 2 |

## Reading this run (2026-12-15)

- **The ark runs out of methalox by about sol 100–150 in almost every seed** (2,400 t at arrival, median 2 t left at sol 700). Every lander trip after that is impossible, so the ~880 sleepers never come down and ground population peaks near 100–130, then drifts down. The outposts build Sabatier plants on their own, but not early enough, or not with enough surplus, to send fuel back up.
- **Oxygen is the main killer (51 % of deaths)**, then overcrowding (22 %), water and food. Most of it happens after the ark can no longer resupply.
- Only the first two milestones are reached within 700 sols; the auto-player doesn't build the shipyard or refit the ark, so later milestones need a smarter player before they say anything.
- This player answers every supply request it can afford. A frugal player who saves fuel for Sabatier/landing pad first may do much better; that difference is itself a balance question (how obvious should fuel economy be in the first hour?).
