import { describe, expect, it } from 'vitest'
import { siteLinks, type SiteSlot } from '../src/render/baseSite'

describe('landed ark base layout', () => {
  it('links the second ring straight to the ark across the cleared first ring', () => {
    const sp = 1.25
    const slots: SiteSlot[] = [
      { uid: 1, def: 'arkhull', done: true, x: 0, z: 0 },
      { uid: 2, def: 'habitat', done: true, x: 2 * sp, z: 0 },
      { uid: 3, def: 'solar', done: true, x: 2 * sp, z: sp },
      { uid: 4, def: 'greenhouse', done: true, x: 0, z: -2 * sp },
    ]
    const links = siteLinks(slots).map(([a, b]) => `${a.uid}-${b.uid}`)
    expect(links).toContain('2-1')
    expect(links).toContain('4-1')
    expect(links).toContain('3-2')
    expect(links).toHaveLength(3)
  })
})
