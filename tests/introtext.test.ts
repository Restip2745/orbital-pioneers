import { describe, expect, it } from 'vitest'
import { Game } from '../src/sim/game'
import { PLANETS } from '../src/data/registry'
import { STEPS } from '../src/ui/tutorial'
import type { SceneView } from '../src/render/scene'

/** The guide has to hold on every world, so it may only name what that world has. */
describe('guide text on every planet', () => {
  for (const id of Object.keys(PLANETS)) {
    it(id, () => {
      const g = new Game({ seed: 'INTRO', missionId: 'hibernation', arrivalIncDeg: 50, planetId: id })
      const text = g.loc(STEPS.map(s => s.body(g, {} as SceneView)).join('\n'))
      const has = (b: string) => g.tier.buildings.some(x => x.id === b)
      for (const [other, p] of Object.entries(PLANETS)) if (other !== id) expect(text).not.toContain(p.name)
      expect(text.includes('溫室氣體工廠')).toBe(has('pfc'))
      expect(text.includes('反射鏡')).toBe(g.tier.orbital.some(o => o.id === 'mirror'))
      expect(text.includes('第二艘方舟')).toBe(!g.planet.liftoff && !g.terrain.ocean)
      if (g.terrain.ocean) expect(text).not.toMatch(/坡度|地基|冰層/)
      if (!has('berm')) expect(text).not.toContain(g.loc('覆土屏蔽'))
    })
  }
})
