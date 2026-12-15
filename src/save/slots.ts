import type { GameState } from '../sim/state'
import { SAVE_VERSION, SaveError, parseSave } from './migrate'

/**
 * Where save files live. The browser build uses localStorage; a desktop build
 * can swap in a file-backed store (one file per key) without touching callers.
 */
export interface SaveBackend {
  get(key: string): string | null
  /** False when the write was refused (quota, private mode, read-only disk). */
  set(key: string, value: string): boolean
  remove(key: string): void
}

/** localStorage can be missing or throw (sandboxed frames, private mode). */
export const localBackend: SaveBackend = {
  get(k) { try { return localStorage.getItem(k) } catch { return null } },
  set(k, v) { try { localStorage.setItem(k, v); return true } catch { return false } },
  remove(k) { try { localStorage.removeItem(k) } catch { /* nothing to do */ } },
}

export type SlotKind = 'auto' | 'manual' | 'archive'

/** What the load list shows without parsing the whole save. */
export interface SaveMeta {
  id: string
  kind: SlotKind
  /** Wall-clock time of the save (ms since epoch). */
  savedAt: number
  planet: string
  sol: number
  gen: number
  seed: string
  bases: number
  population: number
  version: number
  /** Small JPEG data URL of the view when it was saved. */
  thumb?: string
}

export const AUTO_SLOTS = 3
export const MANUAL_SLOTS = 5

const PREFIX = 'orbital-dawn-save:'
const INDEX_KEY = 'orbital-dawn-saves'
const IMPORTED_KEY = 'orbital-dawn-saves-imported'
/** The single slot every build before save slots wrote to. */
export const LEGACY_KEY = 'orbital-pioneers-save-v1'

export const autoId = (i: number) => `auto${i}`
export const manualId = (i: number) => `slot${i}`
export const archiveId = (gen: number) => `gen${gen}`

/** What the caller knows about the game besides its state. */
export interface SaveInfo { planet: string; sol: number; population: number; thumb?: string }

export type LoadResult =
  | { ok: true; state: GameState; meta: SaveMeta; /** Set when the asked-for save was broken and this one was loaded instead. */ fellBackFrom?: SaveMeta }
  | { ok: false; reason: 'corrupt' | 'newer' | 'missing' }

export class SaveStore {
  private index: Record<string, SaveMeta>

  /**
   * `describe` fills in the list label (planet name, sol, population) for saves
   * found from older builds, which wrote no label of their own.
   */
  constructor(
    private readonly backend: SaveBackend = localBackend,
    private readonly describe: (s: GameState) => SaveInfo = s => ({ planet: s.planetName ?? s.planetId, sol: 0, population: 0 }),
    private readonly now: () => number = Date.now,
  ) {
    this.index = this.readIndex()
    this.importLegacy()
  }

  private readIndex(): Record<string, SaveMeta> {
    const raw = this.backend.get(INDEX_KEY)
    if (!raw) return {}
    try {
      const v = JSON.parse(raw) as Record<string, SaveMeta>
      return v && typeof v === 'object' ? v : {}
    } catch { return {} }
  }

  private writeIndex(): boolean {
    return this.backend.set(INDEX_KEY, JSON.stringify(this.index))
  }

  /** Bring the old single save (and the colonies left behind by earlier arks) into the slot list once. */
  private importLegacy(): void {
    // Once only: a save the player deletes later must not come back. The old keys stay as they were.
    if (this.backend.get(IMPORTED_KEY)) return
    let changed = false
    const adopt = (key: string, id: string, kind: SlotKind) => {
      if (this.index[id]) return
      const text = this.backend.get(key)
      if (!text) return
      let st: GameState
      let info: SaveInfo
      try { st = parseSave(text); info = this.describe(st) } catch { return }
      if (!this.backend.set(PREFIX + id, text)) return
      this.index[id] = { ...this.metaOf(st, info, id, kind), savedAt: 0 }
      changed = true
    }
    adopt(LEGACY_KEY, manualId(1), 'manual')
    for (let g = 1; g <= 20; g++) adopt(`${LEGACY_KEY}-gen${g}`, archiveId(g), 'archive')
    if (changed && !this.writeIndex()) return
    this.backend.set(IMPORTED_KEY, '1')
  }

  private metaOf(st: GameState, info: SaveInfo, id: string, kind: SlotKind): SaveMeta {
    return {
      id, kind, savedAt: this.now(), planet: info.planet, sol: Math.floor(info.sol), gen: st.saga?.gen ?? 1, seed: st.seed,
      bases: st.bases.length, population: info.population, version: st.version ?? SAVE_VERSION, thumb: info.thumb,
    }
  }

  /** Every save, newest first. */
  list(kind?: SlotKind): SaveMeta[] {
    return Object.values(this.index).filter(m => !kind || m.kind === kind).sort((a, b) => b.savedAt - a.savedAt)
  }

  meta(id: string): SaveMeta | undefined {
    return this.index[id]
  }

  /** The save "Continue" should open: the newest one that isn't a colony left behind. */
  latest(): SaveMeta | undefined {
    return this.list().find(m => m.kind !== 'archive')
  }

  /** Write a save. A thumbnail that doesn't fit in storage is dropped rather than failing the save. */
  write(id: string, kind: SlotKind, state: GameState, text: string, info: SaveInfo): boolean {
    if (!this.backend.set(PREFIX + id, text)) return false
    const meta = this.metaOf(state, info, id, kind)
    const prev = this.index[id]
    this.index[id] = meta
    if (this.writeIndex()) return true
    delete meta.thumb
    if (this.writeIndex()) return true
    // The index itself won't fit: undo, so the list never points at a save it can't describe.
    if (prev) this.index[id] = prev
    else delete this.index[id]
    return false
  }

  /** The auto slot the next autosave goes to: an empty one, else the oldest. */
  nextAutoId(): string {
    for (let i = 1; i <= AUTO_SLOTS; i++) if (!this.index[autoId(i)]) return autoId(i)
    return this.list('auto').at(-1)!.id
  }

  autosave(state: GameState, text: string, info: SaveInfo): boolean {
    return this.write(this.nextAutoId(), 'auto', state, text, info)
  }

  remove(id: string): void {
    this.backend.remove(PREFIX + id)
    delete this.index[id]
    this.writeIndex()
  }

  /** Read one save as it is. Throws SaveError. */
  private readOne(id: string): GameState {
    const text = this.backend.get(PREFIX + id)
    if (text == null) throw new SaveError('corrupt', 'missing')
    return parseSave(text)
  }

  /**
   * Load a save. If it is broken, fall back to the newest other save that reads
   * (autosaves first, as they are the most recent), and say so.
   * `check` lets the caller reject a state its game can't start from.
   */
  load(id: string, check: (s: GameState) => void = () => {}): LoadResult {
    const meta = this.index[id]
    if (!meta) return { ok: false, reason: 'missing' }
    const tryOne = (m: SaveMeta): GameState | SaveError => {
      try {
        const st = this.readOne(m.id)
        check(st)
        return st
      } catch (e) {
        return e instanceof SaveError ? e : new SaveError('corrupt', (e as Error).message)
      }
    }
    const first = tryOne(meta)
    if (!(first instanceof SaveError)) return { ok: true, state: first, meta }
    // A save from a newer build isn't broken; don't swap in another one behind the player's back.
    if (first.kind === 'newer') return { ok: false, reason: 'newer' }
    const others = this.list().filter(m => m.id !== id && m.kind !== 'archive' && m.seed === meta.seed)
    for (const m of [...others.filter(o => o.kind === 'auto'), ...others.filter(o => o.kind !== 'auto')]) {
      const st = tryOne(m)
      if (!(st instanceof SaveError)) return { ok: true, state: st, meta: m, fellBackFrom: meta }
    }
    return { ok: false, reason: 'corrupt' }
  }
}
