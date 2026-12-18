/** Renders ambient beds off the main thread (each is ~0.1 s of maths on a desktop, more on a phone). */
import { renderBed, type BedId } from './ambientBeds'

self.onmessage = (e: MessageEvent<{ id: BedId; sr: number }>) => {
  const data = renderBed(e.data.id, e.data.sr)
  ;(self as unknown as Worker).postMessage({ id: e.data.id, data }, [data.buffer])
}
