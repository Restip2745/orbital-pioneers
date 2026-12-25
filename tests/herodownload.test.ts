import { afterEach, describe, expect, it, vi } from 'vitest'
import { download } from '../src/render/prologue/hero/load'

// The opening once waited for ever on a file that an in-app browser never answered for.
afterEach(() => vi.unstubAllGlobals())

const silent = (_: string, o: RequestInit) => new Promise<Response>((_, no) => o.signal!.addEventListener('abort', () => no(new Error('aborted'))))

describe('downloading the opening\'s models', () => {
  it('gives up on a file that never answers, after a second try', async () => {
    const f = vi.fn(silent)
    vi.stubGlobal('fetch', f)
    await expect(download('x', 0.02)).rejects.toThrow('no answer')
    expect(f).toHaveBeenCalledTimes(2)
  })

  it('gives up on a file that stops half way', async () => {
    vi.stubGlobal('fetch', async () => new Response(new ReadableStream({ start: c => c.enqueue(new Uint8Array([1])) })))
    await expect(download('x', 0.02)).rejects.toThrow('no answer')
  })

  it('puts the pieces together, and works when only the second try answers', async () => {
    let n = 0
    vi.stubGlobal('fetch', (u: string, o: RequestInit) => (n++ ? Promise.resolve(new Response(new ReadableStream({ start: c => { c.enqueue(new Uint8Array([1, 2])); c.enqueue(new Uint8Array([3])); c.close() } }))) : silent(u, o)))
    expect([...new Uint8Array(await download('x', 0.05))]).toEqual([1, 2, 3])
  })

  it('does not ask twice for a file that is not there', async () => {
    const f = vi.fn(async () => new Response(null, { status: 404 }))
    vi.stubGlobal('fetch', f)
    await expect(download('x', 0.05)).rejects.toThrow('404')
    expect(f).toHaveBeenCalledTimes(1)
  })
})
