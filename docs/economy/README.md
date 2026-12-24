# Lift allocation and outpost economies

On screen the player's part is called 運力分配 (tab: 運力), never 預算: what is shared out is transport capacity, not money. In code it is `budget`.

- `src/sim/budget.ts`: every 30 sols the ark's lander fuel above its safety line is shared out in twentieths between outposts, the second ark and a reserve. Requests inside an outpost's share fly without asking; the rest come to the commander. The shares also set road priority for materials, the shipyard's launch rate and how many sols of life support outposts keep.
- `src/sim/regime.ts`: outposts start on mission rations and, once they have the people and stores, propose shared rations, wages or (self-ruled) trade. Which one follows from their situation (`regimeLean`). Credits only buy life goods, made by the `workshop`; air, water, basic food and beds are always guaranteed.
- Where people are paid, the colony's ration policy no longer applies (`policyFx(g, b)`).

## Balance, 2026-12-24 (6 seeds × 700 sols on Arden, before → after)

| | fuel-first | yard-max |
|---|---|---|
| Ground population (median) | 57 → 225 | 87 → 266 |
| Deaths, all runs | 32 → 32 | 94 → 19 |
| Wiped out | 1/6 → 1/6 | 1/6 → 1/6 |
| Ark tanks ran dry | 2/6 → 1/6 | 1/6 → 1/6 |
| Requests raised with the player (median) | 424 → 284 | 189 → 122 |

The auto-player held back fuel by refusing requests; the budget now flies what fits, so more people come down early. Most of the growth comes from that, not from wages.
