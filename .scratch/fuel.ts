import { Game } from '../src/sim/game'
const g = new Game({ seed: 'BAL001', missionId: 'hibernation', arrivalIncDeg: 30 })
for (const p of [0, 10, 20]) { const e = g.landerEstimate(10, 16, p); console.log(p, e.descentProp.toFixed(1), e.ascentProp.toFixed(1), e.total.toFixed(1)) }
console.log('ship methalox', g.state.ship.stock.methalox, 'cap', g.caps().methaloxT, 'landers', g.state.ship.landers ?? '', 'solSec', g.solSeconds, 'ascent/t', (g as any).ascentFuelPerTonne())
