import { describe, expect, it } from 'vitest'
import { makePerson } from '../src/sim/roster'
import { characterOf, talkingFace } from '../src/ui/faces'

describe('game faces from part layers', () => {
  it('gives new people a part-layer face whose sex and name match', () => {
    const p = makePerson('seed', 7, 'human', 'crew', 2)
    expect(p.face).toMatch(/^[fm]\|/)
    const c = characterOf({ ...p, kind: 'human', id: 7 })
    expect(c.name).toBe(p.name)
    expect(c.look.sex).toBe(p.face!.split('|')[0])
    expect(c.deptIndex).toBe(2)            // 船醫 -> 生醫
  })
  it('gives robots a robot face and keeps their model-code name', () => {
    const r = makePerson('seed', 8, 'robot', 'built', 0)
    expect(r.face).toMatch(/^r\|/)
    expect(characterOf({ ...r, kind: 'robot', id: 8 }).look.sex).toBe('r')
    expect(r.name).toMatch(/^(RG|HL|CN|MT)-\d{3}/)
  })
  it('still draws people from older saves (old picture, no face key)', () => {
    const svg = talkingFace({ name: '林宇恆', role: '工程師', kind: 'human', id: 3, art: 'c001_f_cn_cmd' })
    expect(svg).toContain('class="op-mouth"')
  })
})
