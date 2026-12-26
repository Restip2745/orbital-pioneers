// @ts-nocheck -- reads files with Node, whose types this browser project does not install
import { readFileSync, readdirSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { isPacked, packGlb, unpackGlb } from '../src/render/packedModel'

const files = readdirSync('src/models').filter(f => f.endsWith('.glb.gz'))

describe('packed models', () => {
  it.each(files)('%s comes back byte for byte, and smaller', f => {
    const gz = readFileSync(`src/models/${f}`)
    const glb = gunzipSync(gz)
    const packed = packGlb(glb)
    expect(isPacked(packed.buffer as ArrayBuffer)).toBe(true)
    expect(Buffer.compare(Buffer.from(unpackGlb(packed.buffer as ArrayBuffer)), glb)).toBe(0)
    expect(gzipSync(packed, { level: 9 }).length).toBeLessThan(gz.length * 0.85)
  })
})
