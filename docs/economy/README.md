# Lift allocation and outpost economies

On screen the player's part is called 運力分配 (tab: 運力), never 預算: what is shared out is transport capacity, not money. In code it is `budget`.

- `src/sim/budget.ts`: every 30 sols the ark's lander fuel above its safety line is shared out in twentieths between outposts, the second ark and a reserve. Requests inside an outpost's share fly without asking; the rest come to the commander. The shares also set road priority for materials, the shipyard's launch rate and how many sols of life support outposts keep.
- `src/sim/regime.ts`: outposts start on mission rations and, once they have the people and stores, propose shared rations, wages or (self-ruled) trade. Which one follows from their situation (`regimeLean`). Credits only buy life goods, made by the `workshop`; air, water, basic food and beds are always guaranteed.
- Where people are paid, the colony's ration policy no longer applies (`policyFx(g, b)`).
- `src/sim/moving.ts`: once someone is paid, outposts joined by an open road are compared (purchasing power, crowding, trust, food in store). While a neighbour is clearly better off and has free beds, the wish to move grows, and in the end 2–8 people ask (`moveout` event). The commander lets them go, improves life here, or refuses at a cost in trust. Nobody leaves without an answer. In four test games with two linked outposts of 175–310 adults each, this came up 1–8 times in 500 sols; the wait after letting people go was then doubled.

## Balance, 2026-12-24 (6 seeds × 700 sols on Arden, before → after)

| | fuel-first | yard-max |
|---|---|---|
| Ground population (median) | 57 → 225 | 87 → 266 |
| Deaths, all runs | 32 → 32 | 94 → 19 |
| Wiped out | 1/6 → 1/6 | 1/6 → 1/6 |
| Ark tanks ran dry | 2/6 → 1/6 | 1/6 → 1/6 |
| Requests raised with the player (median) | 424 → 284 | 189 → 122 |

The auto-player held back fuel by refusing requests; the budget now flies what fits, so more people come down early. Most of the growth comes from that, not from wages.

## Opening features one at a time

`src/sim/unlock.ts`: a new game hides what it has no use for yet. When the condition is met, someone aboard or at the outpost introduces the feature (`src/ui/intro.ts`) and it appears, at most one a sol. Saves from before this keep every feature they already meet the condition for.

| Feature | Opens when | Introduced by |
| --- | --- | --- |
| 請求 tab | first outpost, ark in orbit | the ark's AGI 守夜 |
| 晝夜 card and what to do about the night (worlds with long nights) | an outpost's sunset is under 7 sols away, or it is already night there | the ark's AGI 守夜 |
| 方針 tab | 12 people on the ground, or a crisis in sight | first officer |
| 運力分配 (the 請求 tab becomes 運力) | second outpost, or 40 people on the ground | the ark's AGI 守夜 |
| 分配方式 card | an outpost with 12 adults, 20 sols old | that outpost's manager |
| 網路 tab | second outpost | the new outpost's manager |
