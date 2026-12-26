/**
 * Rearranges a model file so that gzip squeezes it far better, without losing a
 * bit. The build does it to every file in src/models (vite.config.ts) and
 * assets.ts undoes it on loading; the files in the repository stay ordinary .glb.
 *
 * Neighbouring vertices are alike, so each value is stored as its difference from
 * the row before, and bytes of the same kind are put side by side.
 */
const MAGIC = 0x314d504f // "OPM1"
const GLB = 0x46546c67
const WIDTH: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }
const PARTS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }

interface Doc {
  bufferViews: { buffer: number, byteOffset?: number, byteLength: number, byteStride?: number }[]
  accessors: { bufferView?: number, componentType: number, type: string }[]
}
interface Block { at: number, rows: number, stride: number, width: number, delta: boolean }

/** The stretches of the binary part that hold rows of numbers. Anything else is copied as it is. */
function blocks(doc: Doc): Block[] {
  const users = new Map<number, Doc['accessors']>()
  for (const a of doc.accessors) if (a.bufferView !== undefined) users.set(a.bufferView, [...users.get(a.bufferView) ?? [], a])
  const out: Block[] = []
  for (const [i, v] of doc.bufferViews.entries()) {
    const a = users.get(i)
    if (a?.length !== 1) continue
    const width = WIDTH[a[0].componentType]
    const stride = v.byteStride ?? width * PARTS[a[0].type]
    if (v.byteLength % stride) continue
    out.push({ at: v.byteOffset ?? 0, rows: v.byteLength / stride, stride, width, delta: a[0].componentType !== 5126 })
  }
  return out
}

function read(b: Uint8Array, at: number, w: number): number {
  let v = 0
  for (let k = 0; k < w; k++) v |= b[at + k] << (8 * k)
  return v
}

export function isPacked(buf: ArrayBuffer): boolean {
  return buf.byteLength > 8 && new DataView(buf).getUint32(0, true) === MAGIC
}

export function packGlb(glb: Uint8Array): Uint8Array {
  const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength)
  if (dv.getUint32(0, true) !== GLB) throw new Error('not a .glb file')
  const len = dv.getUint32(12, true)
  const json = glb.subarray(20, 20 + len)
  const src = glb.subarray(28 + len, 28 + len + dv.getUint32(20 + len, true))
  const out = new Uint8Array(8 + len + src.length)
  const o = new DataView(out.buffer)
  o.setUint32(0, MAGIC, true)
  o.setUint32(4, len, true)
  out.set(json, 8)
  const bin = out.subarray(8 + len)
  bin.set(src)
  for (const { at, rows, stride, width: w, delta } of blocks(JSON.parse(new TextDecoder().decode(json)))) {
    const drop = 32 - 8 * w
    for (let c = 0; c < stride; c += w) {
      let was = 0
      for (let r = 0; r < rows; r++) {
        const now = read(src, at + r * stride + c, w)
        let v = now
        if (delta) {
          const d = ((now - was) << drop) >> drop
          v = (d << 1) ^ (d >> 31) // small steps either way become small numbers
          was = now
        }
        for (let k = 0; k < w; k++) bin[at + (c + k) * rows + r] = v >>> (8 * k)
      }
    }
  }
  return out
}

/** Back to the .glb it was made from, byte for byte. */
export function unpackGlb(buf: ArrayBuffer): ArrayBuffer {
  const src = new Uint8Array(buf)
  const len = new DataView(buf).getUint32(4, true)
  const json = src.subarray(8, 8 + len)
  const bin = src.subarray(8 + len)
  const out = new Uint8Array(28 + len + bin.length)
  const o = new DataView(out.buffer)
  o.setUint32(0, GLB, true)
  o.setUint32(4, 2, true)
  o.setUint32(8, out.length, true)
  o.setUint32(12, len, true)
  o.setUint32(16, 0x4e4f534a, true) // "JSON"
  out.set(json, 20)
  o.setUint32(20 + len, bin.length, true)
  o.setUint32(24 + len, 0x004e4942, true) // "BIN"
  const dst = out.subarray(28 + len)
  dst.set(bin)
  for (const { at, rows, stride, width: w, delta } of blocks(JSON.parse(new TextDecoder().decode(json)))) {
    for (let c = 0; c < stride; c += w) {
      let was = 0
      for (let r = 0; r < rows; r++) {
        let v = 0
        for (let k = 0; k < w; k++) v |= bin[at + (c + k) * rows + r] << (8 * k)
        if (delta) v = was = was + ((v >>> 1) ^ -(v & 1))
        for (let k = 0; k < w; k++) dst[at + r * stride + c + k] = v >>> (8 * k)
      }
    }
  }
  return out.buffer
}
