import { studied } from './research'
import { AGI } from '../data/agi'
import type { Game } from './game'
import { nightSpare } from './longnight'
import { FUEL_RUN_MIN_GAIN } from './game'
import type { BaseState, BuildingState, GameEvent, TransportPayload } from './state'
import type { Person } from './roster'
import { levelOf } from './hinterland'
import { fmtBag, migrate, routeBetween, routeCut } from './network'
import { crisisDef } from './crisis'
import { weatherAt } from './weather'
import { policy, policyFx, policyOption, setPolicy, type PolicyAxis } from './policy'
import { REGIMES, buyPower, goodsDemand, refuseReform, regimeLean, regimeOf, setRegime, type RegimeId } from './regime'
import { movePull, moverCount } from './moving'
import { betterSpot, floats, moored, movePlan, seaPos, startMove } from './ocean'
import { AIR_GAP_M, CREST, drawWave, onDeck, seaHs } from './waves'
import { recall, remember, scheduleFollowup, shiftTrust, trustOf } from './saga'

/**
 * Outpost events: something happens to named people at a base, and the
 * player decides what to do. Some answers need help from the ship (a lander
 * run, a crew member), some cost the base, some are gambles.
 *
 * Each definition is plain data plus functions over the public Game API, so
 * new events (or events for other planets) can be added without touching the
 * simulation core.
 */
export interface EventOption {
  label: string
  detail: string
  /** Why it can't be chosen right now, or ''. */
  blocked?: string
  /** Apply the choice; returns the outcome shown to the player. */
  resolve: () => string
  /** How the outpost takes this answer (trust change), on top of anything the outcome does. */
  trust?: number
}

export interface EventDef {
  id: string
  /** Illustration key for the dialog. */
  art: 'medical' | 'repair' | 'discovery' | 'robot' | 'people' | 'flare' | 'impact' | 'build' | 'crowd' | 'storm'
  /** Only comes as a follow-up to an earlier event (never rolled at random). */
  followOnly?: boolean
  /** Relative likelihood at this base right now (0 = can't happen). */
  weight: (g: Game, b: BaseState) => number
  /** Pick the people and numbers involved; null if it doesn't fit after all. */
  create: (g: Game, b: BaseState) => Omit<GameEvent, 'id' | 'defId' | 'baseId' | 't'> | null
  title: (g: Game, ev: GameEvent, b: BaseState) => string
  text: (g: Game, ev: GameEvent, b: BaseState) => string
  options: (g: Game, ev: GameEvent, b: BaseState) => EventOption[]
  /**
   * Who brings this to the commander (the face on the dialog). Default: the first person
   * involved, if they're still around and able to talk; 'manager' for base-wide matters.
   */
  reporter?: 'manager' | ((g: Game, ev: GameEvent, b: BaseState) => Person | undefined)
}

// Names are also kept on the event, so the outcome text still works after someone dies.
const who = (g: Game, ev: GameEvent, i = 0): string => {
  const p = g.person(ev.people[i])
  return p ? `${p.name}（${p.role}）` : String(ev.vars[`n${i}`] ?? '一名隊員')
}
const nm = (g: Game, ev: GameEvent, i = 0): string => g.person(ev.people[i])?.name ?? String(ev.vars[`n${i}`] ?? '那名隊員')
const alive = (g: Game, ev: GameEvent, i = 0): Person | undefined => g.person(ev.people[i])
/** Someone at the base whose role fits, humans first; `not` excludes people (the patient, the culprit). */
const byRole = (g: Game, b: BaseState, re: RegExp, not: number[] = []): Person | undefined =>
  g.peopleAt(b.id).find(p => re.test(p.role) && !not.includes(p.id)) ?? g.peopleAt(b.id, 'robot').find(p => re.test(p.role) && !not.includes(p.id))
/** Prefer someone whose job this is, else anyone at the base (event creation, uses the game RNG). */
const pickFor = (g: Game, b: BaseState, re: RegExp): Person | undefined =>
  g.pickOne(g.peopleAt(b.id).filter(p => re.test(p.role))) ?? g.pickOne(g.peopleAt(b.id))
/** Who handles structural damage: builders and technicians, else whoever is there. */
const FIXERS = /工程|技師|建造|維修/

/** The person who reports this event to the commander (see EventDef.reporter). */
export function eventReporter(g: Game, ev: GameEvent, b: BaseState, def = eventDef(ev.defId)): Person | undefined {
  const r = def?.reporter
  const p = r === 'manager' ? undefined : r ? r(g, ev, b) : alive(g, ev)
  return p ?? g.manager(b) ?? g.peopleAt(b.id, 'robot')[0]
}

function payload(stock: TransportPayload['stock']): TransportPayload {
  return { colonists: 0, crew: 0, robots: 0, embryos: 0, stock, items: {} }
}

/** The landed ark's base, if the ark has come down. */
function arkBase(g: Game): BaseState | undefined {
  const l = g.state.ship.landed
  return l ? g.state.bases.find(x => x.id === l.baseId) : undefined
}

/** Why the ark base can't reach this base overland, or ''. */
function overland(g: Game, ark: BaseState, b: BaseState): string {
  const r = routeBetween(g, ark.id, b.id)
  if (!r?.done) return `方舟已經降落，「${b.name}」和方舟基地之間還沒有通車的路線。`
  if (r.cut || routeCut(g, r)) return `通往方舟基地的路線被風暴切斷了。`
  return ''
}

/**
 * Help from the ark. In orbit a lander flies it down; once the ark has landed
 * it comes out of the ark base's own stores ('here'), or by road from the ark
 * base to another base ('ground').
 */
type ArkHelp = { via: 'orbit' | 'here' | 'ground'; blocked: string; send: () => boolean }
function sendHelp(g: Game, b: BaseState, stock: TransportPayload['stock']): ArkHelp {
  const ark = arkBase(g)
  if (!ark) {
    const p = payload(stock)
    return { via: 'orbit', blocked: g.transportCheck(b.id, p), send: () => g.transport(b.id, p).ok }
  }
  const keys = Object.keys(stock) as (keyof typeof stock)[]
  const short = keys.some(k => ark.stock[k] < (stock[k] ?? 0)) ? `方舟基地的庫存不夠（需要 ${fmtBag(stock)}）。` : ''
  const via = ark.id === b.id ? 'here' : 'ground'
  const blocked = (via === 'ground' ? overland(g, ark, b) : '') || short
  return {
    via, blocked,
    send: () => {
      if (blocked) return false
      for (const k of keys) {
        ark.stock[k] -= stock[k] ?? 0
        if (via === 'ground') b.stock[k] += stock[k] ?? 0
      }
      return true
    },
  }
}

/** Pick wording by where the ark's help comes from. */
function by(h: ArkHelp, orbit: string, here: string, ground: string): string {
  return h.via === 'orbit' ? orbit : h.via === 'here' ? here : ground
}

/** An answer that turns into a standing policy for the whole colony ([] if it already is one). */
function decree(g: Game, axis: PolicyAxis, id: string, o: { label: string; detail?: string; blocked?: string; also: () => string }): EventOption[] {
  const p = policyOption(axis, id)!
  if (policy(g, axis).id === id) return []
  return [{
    label: o.label, blocked: o.blocked,
    detail: `${o.detail ?? ''}【長期方針，全殖民地】${p.pro}；${p.con}。`,
    resolve: () => { const out = o.also(); setPolicy(g, axis, id, true); return out },
  }]
}

/** Damage goes looking for something to break: reinforced facilities get off three times out of four. */
function victim(g: Game, list: BuildingState[]): BuildingState | undefined {
  const x = g.pickOne(list)
  return x?.hard && g.roll(0.75) ? undefined : x
}

/** Rebuilt to take it: from now on this facility is reinforced (see BuildingState.hard). */
function reinforce(x: BuildingState | undefined): void {
  if (x) { x.hard = true; x.worn = undefined }
}

export const EVENTS: EventDef[] = [
  {
    id: 'illness',
    art: 'medical',
    weight: (g, b) => (g.peopleAt(b.id).length >= 2 ? 3 : 0),
    create: (g, b) => {
      const p = g.pickOne(g.peopleAt(b.id))
      return p ? { people: [p.id], vars: {} } : null
    },
    title: (g, ev) => `${nm(g, ev)}病倒了`,
    // The base doctor reports; with no doctor, the manager, unless the manager is the one who's sick.
    reporter: (g, ev, b) => byRole(g, b, /醫/, ev.people) ?? (g.manager(b)?.id !== ev.people[0] ? g.manager(b) : byRole(g, b, /./, ev.people)),
    text: (g, ev, b) => `${who(g, ev)}高燒不退，呼吸困難。「${b.name}」的醫療艙判斷可能是細粉塵引起的肺部感染，${arkBase(g)?.id === b.id ? '對症的抗生素要從方舟的醫療艙庫存撥出來。' : '基地裡沒有對應的抗生素。'}`,
    options: (g, ev, b) => {
      const med = sendHelp(g, b, { parts: 0.5, food: 0.5 })
      const ark = arkBase(g)
      // The ship's doctor: aboard in orbit, at the ark base once landed.
      const doc = g.peopleAt(ark ? ark.id : 'ship').find(p => p.role === '船醫')
      const hasDoc = g.peopleAt(b.id).some(p => p.role.startsWith('醫師') || p.role === '船醫')
      const opts: EventOption[] = [
        {
          label: by(med, '從方舟送藥品下去', '動用方舟醫療艙的藥品', '從方舟基地送藥品過去'),
          detail: by(med, '派登陸艇送 1 t 醫療物資，幾乎一定能治好。', '從方舟基地的庫存撥出 1 t 醫療物資，幾乎一定能治好。', '車隊從方舟基地運 1 t 醫療物資過去，幾乎一定能治好。'),
          blocked: med.blocked, trust: med.via === 'here' ? 0 : 6,
          resolve: () => (med.send()
            ? by(med, `醫療物資隨登陸艇送達，${nm(g, ev)}在三天後退燒。`, `方舟醫療艙的抗生素派上用場，${nm(g, ev)}在三天後退燒。`, `車隊把藥品送到「${b.name}」，${nm(g, ev)}在三天後退燒。`)
            : by(med, '登陸艇無法出發。', '方舟基地的藥品不夠。', '車隊無法出發。')),
        },
      ]
      // At the ark base the ship's doctor is already on hand: no one needs to travel.
      if (med.via !== 'here') {
        const lift = med.via === 'orbit'
        opts.push({
          label: doc ? `讓船醫${doc.name}${lift ? '隨艇下去' : '從方舟基地趕過去'}` : (lift ? '讓船醫隨艇下去' : '請船醫從方舟基地趕過去'),
          detail: '船醫會留在基地，之後基地的病號都能就地治療。', trust: 10,
          blocked: !doc ? (lift ? '方舟號上沒有船醫了。' : '方舟基地沒有船醫了。') : med.blocked,
          resolve: () => {
            if (!doc || !med.send()) return lift ? '登陸艇無法出發。' : '車隊無法出發。'
            g.movePerson(doc.id, b.id)
            return `船醫${doc.name}帶著藥品${lift ? '降落' : '趕到'}「${b.name}」，${nm(g, ev)}脫離險境。${doc.name}決定留下來當基地的醫生。`
          },
        })
      }
      return [
        ...opts,
        {
          label: '就地隔離治療', detail: `${hasDoc ? '不動用藥品庫存，由基地的醫師照護。九成以上' : studied(g, 'health') ? '不動用方舟資源。約八成五' : '不動用方舟資源。約七成'}機會康復，期間基地人力下降。`,
          resolve: () => {
            g.addLaborMod(b, 0.9, 5, `${nm(g, ev)}隔離治療`)
            if (g.roll(studied(g, 'health') ? (hasDoc ? 0.97 : 0.85) : hasDoc ? 0.92 : 0.7)) {
              // Without a doctor the lungs may not fully recover.
              if (!hasDoc && g.roll(0.5)) scheduleFollowup(g, b, 'illness_after', 15 + g.random() * 20, ev.people, { n0: nm(g, ev) })
              return `${nm(g, ev)}撐過了最危險的一週，慢慢康復。${hasDoc ? '基地裡的醫師功不可沒。' : ''}`
            }
            const p = alive(g, ev)
            if (p) g.removePerson(p.id, `在「${b.name}」病逝`)
            shiftTrust(g, b, -4, `${nm(g, ev)}沒等到藥`)
            scheduleFollowup(g, b, 'memorial', 3 + g.random() * 4, [], { n0: nm(g, ev) })
            return `${nm(g, ev)}沒能撐過去。全基地為${nm(g, ev)}舉行了簡單的告別。`
          },
        },
      ]
    },
  },
  {
    id: 'equipment',
    art: 'repair',
    weight: (_g, b) => (b.buildings.some(x => x.done && !x.broken && x.def !== 'outpost') && b.adults >= 1 ? 3 : 0),
    create: (g, b) => {
      const bld = victim(g, b.buildings.filter(x => x.done && !x.broken && x.def !== 'outpost'))
      const tech = g.pickOne(g.peopleAt(b.id).filter(p => /工程|技師/.test(p.role))) ?? g.pickOne(g.peopleAt(b.id))
      return bld && tech ? { people: [tech.id], vars: { uid: bld.uid, def: bld.def } } : null
    },
    title: (g, ev) => `${g.buildingDef(String(ev.vars.def)).name}嚴重故障`,
    text: (g, ev, b) => `「${b.name}」的${g.buildingDef(String(ev.vars.def)).name}主軸承過熱卡死。${who(g, ev)}回報：備品夠的話一天就能換好，否則只能拆東牆補西牆。`,
    options: (g, ev, b) => {
      const x = b.buildings.find(y => y.uid === ev.vars.uid)
      const name = g.buildingDef(String(ev.vars.def)).name
      const ship = sendHelp(g, b, { parts: 2 })
      return [
        {
          label: '用基地庫存零件修', detail: '消耗 1.5 t 零件，立即恢復運轉。', blocked: b.stock.parts < 1.5 ? '基地零件不到 1.5 t。' : '',
          resolve: () => { b.stock.parts -= 1.5; return `${nm(g, ev)}換上備品，${name}恢復運轉。` },
        },
        // At the landed ark's own base the ark's spares are the base stock above.
        ...(ship.via === 'here' ? [] : [{
          label: by(ship, '方舟緊急空投零件', '', '從方舟基地調零件過來'),
          detail: by(ship, '派登陸艇送 2 t 零件，停機約 1 sol。', '', '車隊從方舟基地運 2 t 零件過來，停機約 1 sol。'), blocked: ship.blocked, trust: 4,
          resolve: () => {
            if (!ship.send()) return by(ship, '登陸艇無法出發。', '', '車隊無法出發。')
            if (x) { x.broken = true; x.downUntil = g.state.t + g.solSeconds }
            return `零件在路上。${name}停機等待，到貨後就會修好。`
          },
        }]),
        {
          label: `讓${nm(g, ev)}拆舊件湊合`, detail: '不花零件，三天後停機大修。這座設施從此容易故障（2.5 倍），直到加固為止；一成機會出意外。', trust: -2,
          resolve: () => {
            if (g.roll(0.1)) {
              const p = alive(g, ev)
              if (p) g.removePerson(p.id, `在搶修${name}時發生意外`)
              scheduleFollowup(g, b, 'memorial', 3 + g.random() * 4, [], { n0: nm(g, ev) })
              if (x) { x.broken = true; x.downUntil = g.state.t + g.solSeconds * 5 }
              return `拆下的零件在加壓時爆裂……${nm(g, ev)}沒能活下來，${name}也停擺了。`
            }
            if (x) { x.broken = true; x.worn = true; x.hard = undefined; x.downUntil = g.state.t + g.solSeconds * 3 }
            return `${nm(g, ev)}用拆下來的舊件讓${name}重新動起來，停機三天。之後它會一直是個容易出毛病的地方。`
          },
        },
        ...decree(g, 'safety', 'strict', {
          label: '停機徹查，今後嚴格檢修', detail: `${name}停機 5 sol。`,
          also: () => {
            if (x) { x.broken = true; x.downUntil = g.state.t + g.solSeconds * 5 }
            return `${name}整座拆開檢查，找出了磨損的原因。從今天起，所有哨站的設施都要定期停機檢修。`
          },
        }),
      ]
    },
  },
  {
    id: 'discovery',
    art: 'discovery',
    weight: (g, b) => (!g.terrain.ocean && g.peopleAt(b.id).length >= 3 ? 2 : 0),
    create: (g, b) => {
      const p = g.pickOne(g.peopleAt(b.id).filter(x => /地質|工程/.test(x.role))) ?? g.pickOne(g.peopleAt(b.id))
      if (!p) return null
      // There's no ice lens worth the name where the whole ground (or the bedrock) is ice.
      const ice = !g.terrain.iceShell && !g.terrain.methaneSea && (g.tile(b.col, b.row).trap ?? 1) > 0.15 && g.roll(0.5)
      return { people: [p.id], vars: { ice: ice ? 1 : 0 } }
    },
    title: (_g, ev) => (ev.vars.ice ? '發現淺層冰透鏡' : '發現高品位礦脈'),
    text: (g, ev, b) => ev.vars.ice
      ? `${who(g, ev)}在「${b.name}」東側兩公里處的探坑裡挖到幾乎純淨的冰，只在地表下 1.5 公尺。`
      : `${who(g, ev)}在一處隕石坑壁發現了富含鐵鎳的角礫岩，品位遠高於基地附近的礦。`,
    options: (g, ev, b) => [
      {
        label: '調派人手開採', detail: `五天內建造人力下降三成，換來${ev.vars.ice ? '約 25 t 水' : '約 12 t 金屬'}。`,
        resolve: () => {
          g.addLaborMod(b, 0.7, 5, '開採新發現')
          if (ev.vars.ice) b.stock.water += 25
          else b.stock.metals += 12
          return `${nm(g, ev)}帶隊開採，${ev.vars.ice ? '25 t 水' : '12 t 金屬'}已經運回基地。`
        },
      },
      {
        label: '詳細記錄、留作研究', detail: '不影響工作，增加 6 點環境研究。',
        resolve: () => { g.state.research += 6; return `${nm(g, ev)}的報告成了這顆星球地質史的重要資料。` },
      },
      {
        label: '設成固定採區', detail: `消耗 3 t 零件，十五天內建造人力下降兩成。【長期影響】「${b.name}」的${ev.vars.ice ? '採水' : '採礦'}產量永久 +15%，但要固定撥人維護，建造人力永久 −3%。`,
        blocked: b.lasting?.some(l => l.id === (ev.vars.ice ? 'icefield' : 'orefield')) ? `「${b.name}」已經有這樣的採區了。` : b.stock.parts < 3 ? '基地零件不到 3 t。' : '',
        resolve: () => {
          b.stock.parts -= 3
          g.addLaborMod(b, 0.8, 15, '開闢採區')
          b.lasting = [...(b.lasting ?? []), ev.vars.ice
            ? { id: 'icefield', text: '固定採冰區：採水產量 +15%，建造人力 −3%', water: 1.15, labor: 0.97 }
            : { id: 'orefield', text: '固定礦區：採礦產量 +15%，建造人力 −3%', metals: 1.15, labor: 0.97 }]
          return `${nm(g, ev)}在那裡立起標樁、鋪好便道。「${b.name}」從此多了一處固定的${ev.vars.ice ? '冰源' : '礦源'}。`
        },
      },
    ],
  },
  {
    id: 'robot',
    art: 'robot',
    weight: (g, b) => (g.peopleAt(b.id, 'robot').length >= 1 ? 2 : 0),
    create: (g, b) => {
      const r = g.pickOne(g.peopleAt(b.id, 'robot'))
      return r ? { people: [r.id], vars: {} } : null
    },
    // The robot is the subject; a technician who looks after the robots reports it.
    reporter: (g, ev, b) => byRole(g, b, /技師|工程|系統/, ev.people) ?? g.manager(b),
    title: (g, ev) => `${nm(g, ev)} 行為異常`,
    text: (g, ev, b) => `${who(g, ev)}這兩天在「${b.name}」外圍反覆繞著同一${g.terrain.ocean ? '座浮標' : '塊岩石'}打轉，還把附近的工具排成一列。日誌顯示它的路徑規劃模組出現了奇怪的自我修改。`,
    options: (g, ev, b) => [
      {
        label: '重置記憶', detail: '安全。三天內這台機器人停工校正。',
        resolve: () => { g.addLaborMod(b, 0.97, 3, '機器人校正'); return `${nm(g, ev)}恢復出廠設定，重新上工。` },
      },
      {
        label: '拆解回收', detail: '少一台機器人，回收 0.3 t 零件。',
        resolve: () => {
          const p = alive(g, ev)
          if (p) g.removePerson(p.id, '被拆解回收')
          b.stock.parts += 0.3
          return `${nm(g, ev)}被拆成零件。有幾個人說有點捨不得。`
        },
      },
      {
        label: '繼續觀察', detail: '可能有研究價值，也可能出事。',
        resolve: () => {
          if (g.roll(0.55)) { g.state.research += 10; return `原來${nm(g, ev)}在那${g.terrain.ocean ? '座浮標' : '塊岩石'}下偵測到異常的熱流。研究 +10。` }
          const x = g.pickOne(b.buildings.filter(y => y.done && !y.broken && y.def !== 'outpost'))
          if (x) x.broken = true
          return `${nm(g, ev)}半夜闖進${x ? g.buildingDef(x.def).name : '設備區'}，撞壞了控制櫃。`
        },
      },
      ...decree(g, 'robots', 'checked', {
        label: '今後全面定期校正',
        also: () => { g.addLaborMod(b, 0.97, 3, '機器人校正'); return `${nm(g, ev)}第一個進廠。之後每台機器人都要定期回廠比對路徑模組。` },
      }),
      ...decree(g, 'robots', 'free', {
        label: '讓機器人放手自主',
        also: () => { g.state.research += 4; return `${nm(g, ev)}的修改沒有被還原，還推送給了其他機器人。它們開始自己找事做，大多時候做得還不錯。` },
      }),
    ],
  },
  {
    id: 'dispute',
    art: 'people',
    // Crowded quarters make quarrels far more likely.
    weight: (g, b) => (g.peopleAt(b.id).length >= 6 ? 2 + g.crowding(b) * 16 : 0),
    reporter: 'manager',
    create: (g, b) => {
      const ppl = g.peopleAt(b.id)
      const a = g.pickOne(ppl)
      const c = g.pickOne(ppl.filter(p => p !== a))
      return a && c ? { people: [a.id, c.id], vars: {} } : null
    },
    title: (g, ev) => `${nm(g, ev, 0)}與${nm(g, ev, 1)}起了衝突`,
    text: (g, ev, b) => `連續加班加上口糧配給，「${b.name}」的氣氛越來越緊繃。${who(g, ev, 0)}在早會上指責${who(g, ev, 1)}的排班不公平，兩人差點動手，其他人也開始選邊站。`,
    options: (g, ev, b) => [
      {
        label: '增加口糧、放一天假', detail: '消耗 1.5 t 食物，之後十天士氣提升、效率 +10%。', blocked: b.stock.food < 1.5 ? '基地食物不到 1.5 t。' : '', trust: 2,
        resolve: () => { b.stock.food -= 1.5; g.addLaborMod(b, 1.1, 10, '士氣提振'); return '一頓像樣的晚餐讓大家冷靜下來。隔天工作效率明顯變好。' },
      },
      {
        label: '重新排班', detail: '五天內效率 −15%，問題解決。',
        resolve: () => { g.addLaborMod(b, 0.85, 5, '重新排班'); return `新的輪班表讓${nm(g, ev, 0)}與${nm(g, ev, 1)}不再同時上工，衝突平息。` },
      },
      {
        label: g.state.ship.landed ? '由你親自調解' : '由你從方舟親自調解', detail: '不花資源，但結果難料。',
        resolve: () => {
          if (g.roll(0.5)) {
            shiftTrust(g, b, 4, '指揮官親自調解')
            if (g.roll(0.6)) scheduleFollowup(g, b, 'dispute_after', 20 + g.random() * 20, ev.people, { good: 1, n0: nm(g, ev, 0), n1: nm(g, ev, 1) })
            return `你的通話讓兩人都退了一步。${nm(g, ev, 1)}主動調整了排班。`
          }
          shiftTrust(g, b, -3, '調解失敗')
          scheduleFollowup(g, b, 'dispute_after', 15 + g.random() * 20, ev.people, { good: 0, n0: nm(g, ev, 0), n1: nm(g, ev, 1) })
          g.addLaborMod(b, 0.8, 8, '基地內部分裂')
          return '調解沒有用，基地分成兩派，接下來一週工作進度落後。'
        },
      },
      ...decree(g, 'hours', 'rest', {
        label: '全殖民地改成輪休制',
        also: () => `公告貼出來的時候，食堂安靜了一下，然後有人開始鼓掌。${nm(g, ev, 0)}和${nm(g, ev, 1)}都分到了連續兩天的休假。`,
      }),
    ],
  },
  {
    id: 'flare',
    art: 'flare',
    // Under a thick atmosphere (and a giant planet's magnetosphere) flare protons never reach the ground.
    weight: (g, b) => (g.planet.surfaceRadiation >= 0.05 && g.peopleAt(b.id).length >= 1 ? 1.5 : 0),
    create: (g, b) => {
      const p = pickFor(g, b, /醫|通訊|系統/)
      return p ? { people: [p.id], vars: {} } : null
    },
    title: () => '太陽閃焰警報',
    text: (g, ev, b) => `方舟號的太陽監測器偵測到一次 X 級閃焰，高能質子大約 12 小時後抵達。「${b.name}」的${who(g, ev)}詢問：要停工躲進屏蔽區嗎？`,
    options: (g, _ev, b) => [
      {
        label: '全員進屏蔽區', detail: '一天內幾乎停工，劑量不增加。', trust: 2,
        resolve: () => { g.addLaborMod(b, 0.1, 1, '閃焰避難'); return '所有人擠在覆土屏蔽下度過了一天。質子風暴過去了。' },
      },
      {
        label: '繼續工作', detail: '不停工，但每人平均多吸收約 40 mSv。大家不會高興。', trust: -6,
        resolve: () => { b.dose += 40; return `工作照常進行。「${b.name}」的平均累積劑量增加了 40 mSv。` },
      },
    ],
  },
  {
    id: 'impact',
    art: 'impact',
    // Grains of a millimetre or two: common enough that an outpost takes one now and then, but any
    // air at all, even as thin as Mars's, burns them up. Only airless worlds see this.
    weight: (g, b) => (g.planet.airless && b.buildings.filter(x => x.done && x.def !== 'outpost').length >= 3 ? 1 : 0),
    create: (g, b) => {
      const x = victim(g, b.buildings.filter(y => y.done && !y.broken && y.def !== 'outpost'))
      const p = pickFor(g, b, FIXERS)
      return x && p ? { people: [p.id], vars: { uid: x.uid, def: x.def } } : null
    },
    title: () => '微隕石撞擊',
    text: (g, ev, b) => `沒有大氣能擋住碎屑。一粒米粒大小的碎屑以每秒幾十公里的速度擊穿了「${b.name}」${g.buildingDef(String(ev.vars.def)).name}的外殼，${who(g, ev)}正在現場評估損害。`,
    options: (g, ev, b) => {
      const x = b.buildings.find(y => y.uid === ev.vars.uid)
      const name = g.buildingDef(String(ev.vars.def)).name
      const ship = sendHelp(g, b, { parts: 3, polymers: 1 })
      return [
        {
          label: '用基地庫存修補', detail: '消耗 2 t 零件。', blocked: b.stock.parts < 2 ? '基地零件不到 2 t。' : '',
          resolve: () => { b.stock.parts -= 2; return `${nm(g, ev)}補好了破口，${name}繼續運轉。` },
        },
        ...(ship.via === 'here' ? [] : [{
          label: by(ship, '請方舟送修補材料', '', '從方舟基地調修補材料'),
          detail: by(ship, '派登陸艇送 4 t 材料，停機 2 sol。', '', '車隊從方舟基地運 4 t 材料過來，停機 2 sol。'), blocked: ship.blocked, trust: 3,
          resolve: () => {
            if (!ship.send()) return by(ship, '登陸艇無法出發。', '', '車隊無法出發。')
            if (x) { x.broken = true; x.downUntil = g.state.t + g.solSeconds * 2 }
            return `修補材料在路上，${name}暫時停機。`
          },
        }]),
        {
          label: '先封起來，之後再說', detail: `${name}停機 10 sol。`,
          resolve: () => { if (x) { x.broken = true; x.downUntil = g.state.t + g.solSeconds * 10 } return `${name}被封鎖，等有空再修。` },
        },
        {
          label: '加裝防撞外殼', detail: `消耗 3 t 金屬與 2 t 零件，停機 4 sol。【長期影響】${name}從此加固，故障和災損都大幅減少。`,
          blocked: b.stock.metals < 3 || b.stock.parts < 2 ? '基地材料不足。' : '',
          resolve: () => {
            b.stock.metals -= 3; b.stock.parts -= 2
            reinforce(x)
            if (x) { x.broken = true; x.downUntil = g.state.t + g.solSeconds * 4 }
            return `${nm(g, ev)}在${name}外面加了一層間隔裝甲，小隕石會先在外層撞成粉末。`
          },
        },
      ]
    },
  },
]

// ── Methane-sea worlds ────────────────────────────────────────────────────

EVENTS.push({
  id: 'flood',
  art: 'impact',
  // Rain on the uplands comes down the river valleys all at once; more often while a storm sits overhead.
  weight: (g, b) => {
    if (!g.terrain.methaneSea || b.buildings.filter(x => x.done && x.def !== 'outpost').length < 2) return 0
    const flow = g.tile(b.col, b.row).flow ?? 0
    return flow < 0.2 ? 0 : flow * (g.solarFactor(b).inStorm ? 4 : 1)
  },
  create: (g, b) => {
    const x = victim(g, b.buildings.filter(y => y.done && !y.broken && y.def !== 'outpost' && !y.annex))
    const p = pickFor(g, b, FIXERS)
    return x && p ? { people: [p.id], vars: { uid: x.uid, def: x.def } } : null
  },
  title: () => '甲烷山洪',
  text: (g, ev, b) => `上游下了一整夜的甲烷雨，河谷裡的液面一個小時漲了將近兩公尺。濁黃的甲烷挾著有機泥沖進「${b.name}」，${g.buildingDef(String(ev.vars.def)).name}的基座泡在零下一百八十度的液體裡。${who(g, ev)}請示怎麼處理。`,
  options: (g, ev, b) => {
    const x = b.buildings.find(y => y.uid === ev.vars.uid)
    const name = g.buildingDef(String(ev.vars.def)).name
    return [
      {
        label: '連夜築堤搶救', detail: '消耗 1 t 金屬與 1 t 零件，兩天內建造人力減半。',
        blocked: b.stock.metals < 1 || b.stock.parts < 1 ? '基地材料不足。' : '', trust: 3,
        resolve: () => { b.stock.metals -= 1; b.stock.parts -= 1; g.addLaborMod(b, 0.5, 2, '築堤搶救'); return `${nm(g, ev)}帶人用冰岩塊和沙袋圍出臨時堤防，${name}保住了。`
          },
      },
      {
        label: '架高基座', detail: '消耗 3 t 金屬與 1 t 零件，停機 5 sol。【長期影響】這座設施從此加固，故障和災損都大幅減少。',
        blocked: b.stock.metals < 3 || b.stock.parts < 1 ? '基地材料不足。' : '', trust: 4,
        resolve: () => {
          b.stock.metals -= 3; b.stock.parts -= 1
          reinforce(x)
          if (x) { x.broken = true; x.downUntil = g.state.t + g.solSeconds * 5 }
          return `${name}整座頂起來，墊上冰岩填方，五天後重新上線。`
        },
      },
      {
        label: '關機等水退', detail: `${name}停機 8 sol。`,
        resolve: () => { if (x) { x.broken = true; x.downUntil = g.state.t + g.solSeconds * 8 } return `${name}斷電封閉，等河水退了再清淤。` },
      },
    ]
  },
})

// ── Moon-like worlds ──────────────────────────────────────────────────────

/** Sols before sunset an outpost that isn't ready for the night asks what to do. */
const NIGHT_ASK = 4
/** Huddled up: life support's share of its usual power, and what is left of the work done. */
export const HUDDLE = { power: 0.5, labor: 0.45 }

const nightShort = (b: BaseState) => Math.max(0, -nightSpare(b))

EVENTS.push({
  id: 'long_night',
  art: 'storm',
  followOnly: true,
  weight: () => 0,
  create: () => null,
  title: (_g, ev) => ev.vars.dark ? '夜裡的電撐不到天亮' : '太陽要下山了，電不夠過夜',
  text: (g, ev, b) => ev.vars.dark
    ? `「${b.name}」正在長夜裡，還要 ${ev.vars.left} sol 才會天亮。${who(g, ev)}回報：剩下的電源和儲存的電只供得起 ${ev.vars.have} kW，維生要 ${ev.vars.need} kW。再不想辦法，艙裡的溫度會一路往下掉。`
    : `再過 ${ev.vars.left} sol，「${b.name}」就要進入 ${ev.vars.sols} sol 的長夜。${who(g, ev)}把帳算了一遍：太陽能板停下來之後，剩下的電源和儲存的電只供得起 ${ev.vars.have} kW，維生要 ${ev.vars.need} kW。照這樣過夜，天亮前就會有人凍死。`,
  options: (g, ev, b) => {
    const core: TransportPayload = { ...payload({ metals: 5, parts: 4 }), items: { reactorCore: 1 } }
    const cores = g.state.ship.items.reactorCore ?? 0
    const kw = g.personKwAt(b)
    const n = Math.min(b.adults - 1, g.tier.lander.passengers, Math.ceil(nightShort(b) / kw))
    const left = b.rates.night?.left ?? 1, dark = b.rates.night?.nightSols ?? 14
    return [
      {
        label: '從方舟送一座反應爐下來', detail: '登陸艇送下反應爐芯和建材，接到就開工。100 kW，日夜都有電。', trust: 3,
        blocked: cores < 1 ? '方舟已經沒有反應爐芯。' : g.transportCheck(b.id, core),
        resolve: () => {
          if (!g.transport(b.id, core).ok) return '登陸艇派不出去，只能靠現有的電想辦法。'
          g.planBuilding(b.id, 'reactor')
          return `反應爐芯已經上了登陸艇。${nm(g, ev)}帶人先把基座整好，等它一落地就裝。`
        },
      },
      {
        label: '集中過夜，能省則省', trust: -1,
        detail: `所有人搬進同一座艙，關掉其他艙室的暖氣和照明，維生用電降到${Math.round(HUDDLE.power * 100)}%。到日出為止，建造人力剩不到一半。`,
        resolve: () => {
          b.huddle = g.state.t + (b.rates.night?.up === false ? left : left + dark) * g.solSeconds
          return `「${b.name}」的人把床墊拖進中央艙，輪流值夜。暖氣只留一間，大家靠講故事打發這一夜。`
        },
      },
      {
        label: `送 ${Math.max(0, n)} 人回方舟休眠`, detail: '搭登陸艇離開，剩下的電夠留守的人用。',
        blocked: g.state.ship.landed ? '方舟已經降落，沒有軌道上的休眠艙可回。' : n < 1 ? '沒有人可以送走。' : g.landersFree() < 1 ? '沒有可用的登陸艇。' : '',
        resolve: () => { const r = g.sendToStasis(b.id, n); return r.ok ? `${n} 個人搭最後一班登陸艇上去休眠，答應天亮了再回來。` : `登陸艇派不出去：${r.msg ?? ''}` },
      },
      {
        label: '照常運作，自己想辦法', detail: '什麼都不改。沒有及時補上電源的話，會有人死。', trust: -4,
        resolve: () => `${nm(g, ev)}沉默了一會，說會想辦法多接一點電。`,
      },
    ]
  },
})

/** An outpost that can't make it through the coming night brings it up while there is still time; again if something fails in the dark. */
export function startNightWarning(g: Game, b: BaseState): boolean {
  const s = g.state, n = b.rates.night
  if (!n || (n.up ? n.left > NIGHT_ASK : n.left < 0.5) || g.basePopulation(b) === 0 || nightShort(b) < 0.5 || (b.huddle ?? 0) > s.t) return false
  if ((b.nightAsked ?? -Infinity) > s.t - (n.up ? 10 : 5) * g.solSeconds || s.events?.some(e => e.baseId === b.id)) return false
  // Already on its way: a power plant nearly up, or a core coming down.
  if (b.buildings.some(x => !x.done && ((g.buildingDef(x.def).power ?? 0) > 0 || g.buildingDef(x.def).storage))) return false
  b.nightAsked = s.t
  const p = pickFor(g, b, FIXERS)
  const ev: GameEvent = {
    id: s.nextId++, defId: 'long_night', baseId: b.id, t: s.t, people: p ? [p.id] : [],
    vars: { dark: n.up ? 0 : 1, n0: p?.name ?? '', left: n.left.toFixed(1), sols: n.nightSols.toFixed(0), have: Math.round(Math.min(n.gen, n.ready)), need: Math.round(b.rates.lifePower ?? 0) },
  }
  ;(s.events ??= []).push(ev)
  g.log('warn', `「${b.name}」：電不夠撐過長夜。`)
  g.interrupted = true
  g.onEvent('outpostEvent', ev)
  return true
}

// ── Tidally locked worlds ─────────────────────────────────────────────────

/** Facilities out in the open that a gale can tear up: arrays, turbines, and anything out in the hinterland. */
const exposed = (g: Game, b: BaseState) => b.buildings.filter(y => {
  if (!y.done || y.broken || y.def === 'outpost') return false
  const d = g.buildingDef(y.def)
  return !!d.solarPeakKw || d.scalesWith === 'wind' || y.annex !== undefined
})

EVENTS.push({
  id: 'gale',
  art: 'impact',
  // Only while a gale is actually over the outpost or its hinterland.
  weight: (g, b) => {
    if (!g.planet.tidalLock || !exposed(g, b).length) return 0
    const here = g.solarFactor(b).inStorm || (b.annexes ?? []).some(a => a.cut)
    return here ? 8 : 0
  },
  create: (g, b) => {
    const x = victim(g, exposed(g, b))
    const p = pickFor(g, b, FIXERS)
    return x && p ? { people: [p.id], vars: { uid: x.uid, def: x.def, gust: Math.round(150 + g.random() * 90) } } : null
  },
  title: () => '暴風撲向哨站',
  text: (g, ev, b) => `夜面的冷空氣越過晨昏線傾瀉而下，「${b.name}」測到每小時 ${ev.vars.gust} 公里的陣風，沙石打在艙壁上像下冰雹。${g.buildingDef(String(ev.vars.def)).name}的固定索已經斷了兩條，整座結構在風裡晃。${who(g, ev)}請示怎麼處理。`,
  options: (g, ev, b) => {
    const x = b.buildings.find(y => y.uid === ev.vars.uid)
    const name = g.buildingDef(String(ev.vars.def)).name
    return [
      {
        label: '冒著暴風出去加固', detail: '消耗 2 t 零件，三天內建造人力減半；有人可能受傷。',
        blocked: b.stock.parts < 2 ? '基地零件不足。' : '', trust: 3,
        resolve: () => {
          b.stock.parts -= 2
          g.addLaborMod(b, 0.5, 3, '暴風搶修')
          if (g.roll(0.3)) { g.addLaborMod(b, 0.85, 8, '搶修受傷'); return `${nm(g, ev)}帶人頂著暴風把${name}重新拉好，回來時有兩個人被飛石砸傷，要休養一陣子。` }
          return `${nm(g, ev)}帶人頂著暴風把${name}重新拉好，全員平安回到艙內。`
        },
      },
      {
        label: '收起來順風擺放', detail: `${name}停機 3 sol，等風過了再展開。`,
        resolve: () => { if (x) { x.broken = true; x.downUntil = g.state.t + g.solSeconds * 3 } return `${name}收攏、轉成順風，三天後重新展開。` },
      },
      {
        label: '讓它硬撐', detail: '不花材料，但有一半機會整座吹壞，修好要 12 sol。', trust: -2,
        resolve: () => {
          if (g.roll(0.5)) { if (x) { x.broken = true; x.downUntil = g.state.t + g.solSeconds * 12 } return `凌晨一陣強風，${name}整座翻倒，零件散了一公里。要十幾天才修得好。` }
          return `${name}撐過去了，只是少了幾塊面板。`
        },
      },
    ]
  },
})

// ── Heavy worlds (super-Earths) ──────────────────────────────────────────

EVENTS.push(
  {
    id: 'quake',
    art: 'impact',
    // A big rocky planet keeps more of its heat: its crust moves, and it shakes.
    weight: (g, b) => (g.planet.gravity > 12 && b.buildings.filter(x => x.done && x.def !== 'outpost' && x.def !== 'arkhull').length >= 2 ? 1.2 : 0),
    create: (g, b) => {
      const x = victim(g, b.buildings.filter(y => y.done && !y.broken && y.def !== 'outpost' && y.def !== 'arkhull'))
      const p = pickFor(g, b, FIXERS)
      return x && p ? { people: [p.id], vars: { uid: x.uid, def: x.def, m: g.roll(0.3) ? 6.4 : g.roll(0.5) ? 5.8 : 5.3 } } : null
    },
    title: () => '地震',
    text: (g, ev, b) => `規模 ${ev.vars.m} 的地震從斷層帶傳到「${b.name}」，持續了將近一分鐘。在 ${(g.planet.gravity / 9.81).toFixed(2)} g 下，什麼東西倒下來都特別重：${g.buildingDef(String(ev.vars.def)).name}的基座裂了，管線也鬆脫了。${who(g, ev)}請示怎麼處理。`,
    options: (g, ev, b) => {
      const x = b.buildings.find(y => y.uid === ev.vars.uid)
      const name = g.buildingDef(String(ev.vars.def)).name
      return [
        {
          label: '全員搶修', detail: '消耗 2 t 零件，三天內建造人力減半。', blocked: b.stock.parts < 2 ? '基地零件不到 2 t。' : '', trust: 2,
          resolve: () => { b.stock.parts -= 2; g.addLaborMod(b, 0.5, 3, '地震搶修'); return `${nm(g, ev)}帶人灌漿補基座、重接管線，${name}恢復運轉。` },
        },
        {
          label: '改建隔震基座', detail: '消耗 3 t 金屬與 2 t 零件，停機 5 sol。【長期影響】這座設施從此加固，故障和災損都大幅減少。',
          blocked: b.stock.metals < 3 || b.stock.parts < 2 ? '基地材料不足。' : '', trust: 4,
          resolve: () => {
            b.stock.metals -= 3; b.stock.parts -= 2
            reinforce(x)
            if (x) { x.broken = true; x.downUntil = g.state.t + g.solSeconds * 5 }
            return `${name}拆下來架到橡膠與鋼板疊成的隔震墊上，五天後重新上線。`
          },
        },
        {
          label: '先停機，等餘震過去', detail: `${name}停機 12 sol。`,
          resolve: () => { if (x) { x.broken = true; x.downUntil = g.state.t + g.solSeconds * 12 } return `${name}關機隔離，等餘震平息再處理。` },
        },
      ]
    },
  },
  {
    id: 'gravity_strain',
    art: 'medical',
    // Above 1 g people wear out: backs, knees, hearts. Robots don't mind.
    weight: (g, b) => (g.humanLaborMul() < 0.9 && b.adults >= 10 ? 0.8 : 0),
    create: (g, b) => {
      const p = pickFor(g, b, /醫/)
      return p ? { people: [p.id], vars: { n: Math.max(2, Math.round(b.adults * 0.12)) } } : null
    },
    title: () => '高重力勞損',
    text: (g, ev, b) => `「${b.name}」的醫務室這週收了 ${ev.vars.n} 個人：椎間盤突出、膝蓋積水，還有兩個人站起來就頭暈。${who(g, ev)}說，在 ${(g.planet.gravity / 9.81).toFixed(2)} g 下扛了幾個月的建材，身體開始討債了。`,
    options: (g, ev, b) => {
      const n = Number(ev.vars.n)
      return [
        {
          label: '輪班休養', detail: '20 sol 內建造人力 −30%，大家把身體養回來。', trust: 4,
          resolve: () => { g.addLaborMod(b, 0.7, 20, '高重力輪休'); remember(g, b, 3, '高重力勞損時，指揮部讓大家輪班休養', ev.people); return `排班表重新排過，每個人每三天休一天。${nm(g, ev)}說，大家終於睡得著了。` },
        },
        {
          label: '做外骨骼', detail: '消耗 4 t 零件與 1 t 聚合物，替重活的人做動力外骨骼。', trust: 2,
          blocked: b.stock.parts < 4 || b.stock.polymers < 1 ? '基地材料不足。' : '',
          resolve: () => { b.stock.parts -= 4; b.stock.polymers -= 1; return `工坊趕出 ${n} 套下肢外骨骼，搬運和登高的活都靠它們撐腰。` },
        },
        {
          label: '照常趕工', detail: '不影響進度，但可能有人傷得更重。', trust: -4,
          resolve: () => {
            if (g.roll(0.25)) {
              g.addLaborMod(b, 0.8, 30, '高重力傷病')
              return `一名隊員在搬運時腰椎骨折，${nm(g, ev)}說接下來一個月好幾個人都只能做輕活。`
            }
            return '大家咬著牙撐過去了，只是醫務室的止痛藥少得很快。'
          },
        },
      ]
    },
  },
)

// ── Ice-shell worlds ──────────────────────────────────────────────────────

const OCEAN_CHOICE = { protect: '保護海洋', study: '謹慎研究', exploit: '照樣開採' } as const

EVENTS.push(
  {
    id: 'icequake',
    art: 'impact',
    // Tides flex the shell hardest where it is thin and cracked.
    weight: (g, b) => {
      if (!g.terrain.iceShell || b.buildings.filter(x => x.done && x.def !== 'outpost').length < 2) return 0
      return 0.4 + 1.6 * (g.tile(b.col, b.row).heat ?? 0)
    },
    create: (g, b) => {
      const x = victim(g, b.buildings.filter(y => y.done && !y.broken && y.def !== 'outpost'))
      const p = pickFor(g, b, FIXERS)
      return x && p ? { people: [p.id], vars: { uid: x.uid, def: x.def } } : null
    },
    title: () => '冰震',
    text: (g, ev, b) => `伴月經過近點，潮汐把冰殼拉得吱嘎作響。「${b.name}」腳下的裂紋錯動了幾公分，${g.buildingDef(String(ev.vars.def)).name}的支架歪了，管線接頭在漏氣。${who(g, ev)}請示怎麼處理。`,
    options: (g, ev, b) => {
      const x = b.buildings.find(y => y.uid === ev.vars.uid)
      const name = g.buildingDef(String(ev.vars.def)).name
      return [
        {
          label: '立刻停工搶修', detail: '消耗 1.5 t 零件，兩天內建造人力減半。', blocked: b.stock.parts < 1.5 ? '基地零件不到 1.5 t。' : '', trust: 2,
          resolve: () => { b.stock.parts -= 1.5; g.addLaborMod(b, 0.5, 2, '冰震搶修'); return `${nm(g, ev)}帶人重新校正支架、換掉漏氣的接頭，${name}恢復運轉。` },
        },
        {
          label: '改用可撓接頭重建', detail: '消耗 3 t 零件與 1 t 聚合物，停機 4 sol。【長期影響】這座設施從此加固，故障和災損都大幅減少。',
          blocked: b.stock.parts < 3 || b.stock.polymers < 1 ? '基地材料不足。' : '', trust: 4,
          resolve: () => {
            b.stock.parts -= 3; b.stock.polymers -= 1
            reinforce(x)
            if (x) { x.broken = true; x.downUntil = g.state.t + g.solSeconds * 4 }
            return `${name}拆下來改裝可撓接頭與滑動支座，四天後重新上線。`
          },
        },
        {
          label: '先停機，等裂縫穩定', detail: `${name}停機 12 sol。`,
          resolve: () => { if (x) { x.broken = true; x.downUntil = g.state.t + g.solSeconds * 12 } return `${name}關機隔離，等冰殼安定下來再處理。` },
        },
      ]
    },
  },
  {
    id: 'ark_fuel',
    // A forecast from the ark's own tanks: its AGI gives it, and the supply officer acts on it.
    reporter: () => AGI,
    art: 'flare',
    followOnly: true,
    weight: () => 0,
    create: () => null,
    title: (_g, ev) => Number(ev.vars.level) >= 2 ? '方舟燃料告急' : '方舟燃料偏低',
    text: (g, ev, b) => {
      const pad = g.hasBuilding(b, 'pad')
      const trips = Math.floor(Number(ev.vars.fuel) / Number(ev.vars.trip))
      const head = Number(ev.vars.level) >= 2
        ? `方舟的甲烷液氧只剩 ${Math.round(Number(ev.vars.fuel))} t，只夠登陸艇空載往返「${b.name}」${trips} 趟。燃料一旦用完，停在船上的登陸艇就一艘也飛不下去，地面囤再多燃料也送不上來。`
        : `方舟的甲烷液氧降到 ${Math.round(Number(ev.vars.fuel))} t，照現在的用法撐不了多久，大約只剩空載往返「${b.name}」${trips} 趟的量。趁還有餘裕，該讓地面開始把燃料送上來了。`
      return head + (pad ? `「${b.name}」的登陸墊上現在有 ${Math.round(b.stock.methalox)} t。` : `目前還沒有哨站能從地面加注回程燃料，得先送下登陸墊和燃料廠。`)
    },
    options: (g, ev, b) => {
      const gain = g.fuelRunGain(b)
      const blocked = g.landersFree() < 1 ? '沒有可用的登陸艇。'
        : !g.hasBuilding(b, 'pad') ? '沒有哨站蓋好登陸墊。'
          : gain < FUEL_RUN_MIN_GAIN ? `「${b.name}」的燃料盈餘還不夠一趟。` : undefined
      return [
        {
          label: '派空艇回收燃料', detail: `空載登陸艇下到「${b.name}」，把地面的燃料載回方舟。`, blocked,
          resolve: () => {
            const r = g.fuelRun(b.id)
            return r.ok ? `${nm(g, ev)}把空艇排上下一個窗口，去「${b.name}」回收燃料。` : `派不出去：${r.msg ?? ''}`
          },
        },
        {
          label: '知道了', detail: '之後每一趟都要先算好燃料。',
          resolve: () => `${nm(g, ev)}把剩餘燃料標成紅色，之後每一趟出發前都會先回報還剩幾趟。`,
        },
      ]
    },
  },
  {
    id: 'ocean_life',
    art: 'discovery',
    followOnly: true,
    weight: () => 0,
    create: () => null,
    title: () => '海水樣本裡的訊號',
    text: (g, ev, b) => `「${b.name}」從 ${Number(ev.vars.km).toFixed(1)} km 深的鑽孔抽上第一批海水。${who(g, ev)}回報：樣本裡有不該存在的東西，硫化物和甲烷的比例偏離化學平衡，濾膜上還留著一層奈米級的有機膜。可能只是熱泉化學，也可能是活的。要怎麼處理這口鑽孔？`,
    options: (g, ev, b) => [
      {
        label: OCEAN_CHOICE.protect, detail: '封住鑽孔，全星球都不開採海水。研究 +40，殖民者會記得這個決定。', trust: 5,
        resolve: () => {
          g.state.ocean!.choice = 'protect'
          g.state.research += 40
          remember(g, b, 6, '方舟下令封住通往海洋的鑽孔，保護海裡可能的生命', ev.people)
          return `鑽孔灌入無菌冰塞封存。${nm(g, ev)}把樣本分成十份冷凍保存，「${b.name}」的人說，這是他們來到這裡後最驕傲的一天。`
        },
      },
      {
        label: OCEAN_CHOICE.study, detail: '只用無菌採樣，海水提取廠可以蓋，但要經過滅菌過濾，產量 −40%。研究 +25。', trust: 2,
        resolve: () => {
          g.state.ocean!.choice = 'study'
          g.state.research += 25
          return `鑽孔加裝無菌閥和紫外線滅菌段。${nm(g, ev)}開始每週取一次樣，抽上來的海水都會先滅菌再處理。`
        },
      },
      {
        label: OCEAN_CHOICE.exploit, detail: '照常開採，海水提取廠全速運轉。研究 +10，有些殖民者會不滿。', trust: -8,
        resolve: () => {
          g.state.ocean!.choice = 'exploit'
          g.state.research += 10
          remember(g, b, -6, '方舟決定照樣抽取可能有生命的海水', ev.people)
          return `樣本歸檔，鑽孔照常運作。${nm(g, ev)}沒有再說什麼，但「${b.name}」的晚餐桌上安靜了好幾天。`
        },
      },
    ],
  },
)

/** The ark's tanks are running low (see Game.arkFuelLines): level 1 early, 2 last call. */
export function startFuelWarning(g: Game, b: BaseState, level: number, trip: number): void {
  const s = g.state
  // The supply officer keeps the tank books; else a pilot, who knows what a round trip burns.
  const crew = (s.roster ?? []).filter(x => x.loc === 'ship' && x.kind === 'human')
  const p = crew.find(x => /補給/.test(x.role)) ?? g.pickOne(crew.filter(x => /駕駛|領航/.test(x.role)))
    ?? g.pickOne(crew)
  s.events ??= []
  const ev: GameEvent = { id: s.nextId++, defId: 'ark_fuel', baseId: b.id, t: s.t, people: p ? [p.id] : [], vars: { fuel: s.ship.stock.methalox, trip, level } }
  ev.people.forEach((id, i) => { ev.vars[`n${i}`] = g.person(id)?.name ?? '' })
  s.events.push(ev)
  g.log('warn', `${level >= 2 ? '方舟燃料告急' : '方舟燃料偏低'}：剩 ${Math.round(s.ship.stock.methalox)} t。`)
  g.interrupted = true
  g.onEvent('outpostEvent', ev)
}

/** The first borehole has broken through: the base reports what came up with the water. */
export function startOceanEvent(g: Game, b: BaseState): void {
  const s = g.state
  const p = g.pickOne(g.peopleAt(b.id).filter(x => /化學|醫|生/.test(x.role))) ?? g.pickOne(g.peopleAt(b.id))
  s.events ??= []
  const ev: GameEvent = { id: s.nextId++, defId: 'ocean_life', baseId: b.id, t: s.t, people: p ? [p.id] : [], vars: { km: g.tile(b.col, b.row).shellKm ?? 0 } }
  ev.people.forEach((id, i) => { ev.vars[`n${i}`] = g.person(id)?.name ?? '' })
  s.events.push(ev)
  g.log('warn', `「${b.name}」：海水樣本裡的訊號。`)
  g.interrupted = true
  g.onEvent('outpostEvent', ev)
}

EVENTS.push(
  {
    id: 'crowding',
    art: 'crowd',
    weight: (g, b) => (g.crowding(b) > 0.05 ? 3 + g.crowding(b) * 20 : 0),
    create: (g, b) => {
      const m = g.manager(b)
      return m ? { people: [m.id], vars: {} } : null
    },
    title: () => '宿舍擠爆了',
    text: (g, ev, b) => `${who(g, ev)}回報：「${b.name}」現在住了 ${g.basePopulation(b)} 人，居住艙只設計給 ${b.rates.housing} 人。大家輪流睡覺，空氣處理機日夜滿載，已經有人在抱怨了。`,
    options: (g, ev, b) => {
      const hab = g.canBuild(b, 'habitat')
      const n = Math.max(1, g.basePopulation(b) - b.rates.housing)
      const ark = arkBase(g)
      // Once the ark has landed nobody goes back to sleep in orbit: crowded outposts send people to the ark base by road instead.
      const relieve: EventOption[] = !ark ? [{
        label: `送 ${n} 人回方舟休眠`, detail: '派登陸艇接人，回到休眠艙等擴建完成。',
        blocked: g.landersFree() < 1 ? '沒有可用的登陸艇。' : '',
        resolve: () => {
          const r = g.sendToStasis(b.id, n)
          return r.ok ? `${n} 人回到方舟號休眠，「${b.name}」鬆了一口氣。` : r.msg
        },
      }] : ark.id === b.id ? [] : [{
        label: `送 ${n} 人去方舟基地暫住`, detail: '搭車隊遷到方舟基地，等擴建完成。',
        blocked: overland(g, ark, b) || (n > b.adults - 1 ? `「${b.name}」至少要留 1 人。` : ''),
        resolve: () => {
          const r = migrate(g, b.id, ark.id, n, 0)
          return r.ok ? `${n} 人搭車隊前往方舟基地，「${b.name}」鬆了一口氣。` : r.msg
        },
      }]
      const from = ark && ark.id !== b.id ? '方舟基地' : '方舟'
      return [
        {
          label: '全力趕工加蓋居住艙', trust: 2, detail: hab ? `材料不足（${hab}），先排入計畫${ark?.id === b.id ? '' : `並請${from}補料`}。` : '立刻開工，接下來五天大家輪班趕工（效率 +15%）。',
          resolve: () => {
            if (hab) { g.planBuilding(b.id, 'habitat'); return ark?.id === b.id ? `居住艙已排入計畫，${nm(g, ev)}正在列材料清單。` : `居住艙已排入計畫，${nm(g, ev)}正在列材料清單給${from}。` }
            g.queueBuilding(b.id, 'habitat')
            g.addLaborMod(b, 1.15, 5, '趕工擴建')
            return '新的居住艙開工了，大家知道有盡頭，抱怨少了很多。'
          },
        },
        ...relieve,
        {
          label: '先忍耐一下', detail: '十天內效率 −10%，衝突更容易發生。', trust: -4,
          resolve: () => { g.addLaborMod(b, 0.9, 10, '擁擠'); return `${nm(g, ev)}說會盡量安撫大家，但不保證能撐多久。` },
        },
      ]
    },
  },
  {
    id: 'proposal',
    art: 'build',
    weight: () => 0, // raised by the base itself, never at random
    create: () => null,
    title: (g, ev) => `建設提案：${g.buildingDef(String(ev.vars.def)).name}`,
    text: (g, ev, b) => `${who(g, ev)}回報：「${b.name}」準備建造${g.buildingDef(String(ev.vars.def)).name}。理由：${ev.vars.why}`,
    options: (g, ev, b) => {
      const main = String(ev.vars.def)
      const alts = String(ev.vars.alts || '').split(',').filter(Boolean)
      const costText = (id: string) => {
        const c = g.buildingCost(g.buildingDef(id))
        return Object.entries(c).map(([k, v]) => `${STOCK_LABEL[k] ?? k} ${v}`).join('、') + ` · ${g.buildingDef(id).labor} 工`
      }
      const go = (id: string) => () => {
        const r = g.queueBuilding(b.id, id)
        return r.ok ? `${nm(g, ev)}：「收到，${g.buildingDef(id).name}開工。」` : r.msg
      }
      return [
        { label: `核准：建造${g.buildingDef(main).name}`, detail: costText(main), blocked: g.canBuild(b, main), resolve: go(main) },
        ...alts.map(id => ({ label: `改蓋${g.buildingDef(id).name}`, detail: costText(id), blocked: g.canBuild(b, id), resolve: go(id) })),
        {
          label: '暫緩', detail: '兩個 sol 內不再提案。',
          resolve: () => { b.nextAutoT = g.state.t + g.solSeconds * 2; return `${nm(g, ev)}：「了解，先把人力放在手邊的工作上。」` },
        },
        {
          label: '以後交給管理者決定', detail: '這座基地之後自行開工，不再逐項詢問（可在基地頁改回）。', trust: 3,
          resolve: () => { b.askBuild = false; return go(main)() },
        },
      ]
    },
  },
)

// ── The planet's crisis, part-way through ──────────────────────────────────

EVENTS.push({
  id: 'crisis_mid',
  art: 'repair',
  followOnly: true,
  weight: () => 0,
  create: () => null,
  title: g => crisisDef(g)?.mid.title ?? '',
  text: (g, ev, b) => `${crisisDef(g)?.mid.text ?? ''}「${b.name}」的${who(g, ev)}請你決定。`,
  options: (g, ev, b) => {
    const mid = crisisDef(g)!.mid
    const c = g.state.crisis
    const left = c ? Math.max(1, (c.end - g.state.t) / g.solSeconds) : 1
    const list = b.buildings.filter(x => x.done && x.def !== 'outpost' && x.def !== 'arkhull')
    const ready = list.length > 0 && list.filter(x => x.hard).length >= list.length / 2
    const risk = Math.min(0.4, 0.16 * (ready ? 0.4 : 1) * policyFx(g, b).accidents)
    return [
      {
        label: mid.act, detail: `消耗 2 t 零件，到危機結束前設施故障減半。約 ${Math.round(risk * 100)}% 機會有人回不來${ready ? '（設施大多已加固，比較安全）' : ''}。`,
        blocked: b.stock.parts < 2 ? '基地零件不到 2 t。' : '', trust: 3,
        resolve: () => {
          b.stock.parts -= 2
          b.crisisGuard = true
          if (g.roll(risk)) {
            const name = nm(g, ev)
            const p = alive(g, ev)
            if (p) g.removePerson(p.id, `在「${crisisDef(g)!.name}」的搶修中罹難`)
            scheduleFollowup(g, b, 'memorial', left + 3, [], { n0: name })
            return `${name}${mid.actDone}但在回程途中，${name}的安全繩斷了，沒能回到氣閘。`
          }
          return `${nm(g, ev)}${mid.actDone}`
        },
      },
      {
        label: mid.cut, detail: '沒有人冒險。到危機結束前建造人力減半，兩座設施停機。', trust: -1,
        resolve: () => {
          g.addLaborMod(b, 0.5, left, '危機降載')
          for (let i = 0; i < 2; i++) {
            const x = g.pickOne(list.filter(y => !y.broken && !runsAlways(g, y)))
            if (x) { x.broken = true; x.downUntil = c?.end ?? g.state.t }
          }
          return `「${b.name}」把能關的都關了，大家擠在一起等它過去。`
        },
      },
      {
        label: '照常運作，賭它不會惡化', detail: '不花資源。一半機會沒事，一半機會三座設施損壞、大家會記住這個決定。',
        resolve: () => {
          if (g.roll(0.5)) return '一整晚沒有人睡得著，但它撐住了。'
          for (let i = 0; i < 3; i++) {
            const x = victim(g, list.filter(y => !y.broken))
            if (x) { x.broken = true; x.downUntil = g.state.t + g.solSeconds * 6 }
          }
          shiftTrust(g, b, -7, '危機中放著險情不管')
          return `凌晨四點，最壞的情況發生了。好幾座設施同時停擺，大家花了一整天才穩住局面。`
        },
      },
    ]
  },
})

/** Never the ones that keep people breathing. */
const runsAlways = (g: Game, x: BuildingState): boolean => {
  const d = g.buildingDef(x.def)
  return d.category === 'living' || d.category === 'energy' || d.id === 'icemine'
}

// ── Relations with the command, and events that come back ─────────────────────
EVENTS.push(
  {
    id: 'grievance',
    art: 'people',
    // Low trust boils over.
    weight: (g, b) => (trustOf(b) < 35 && g.peopleAt(b.id).length >= 3 ? 3 + (35 - trustOf(b)) / 5 : 0),
    create: (g, b) => {
      const m = g.manager(b)
      return m ? { people: [m.id], vars: { past: recall(g, b) } } : null
    },
    title: (_g, _ev, b) => `「${b.name}」的居民有怨言`,
    text: (g, ev, b) => `${who(g, ev)}代表大家發言：「${ev.vars.past ? `${ev.vars.past}` : ''}大家覺得方舟只把我們當成幹活的工具：要東西的時候想到我們，我們需要的時候卻排在最後。」「${b.name}」的工作進度已經開始拖慢。`,
    options: (g, _ev, b) => {
      const help = sendHelp(g, b, { food: 2, parts: 1 })
      return [
        {
          label: by(help, '送一批補給下去表達誠意', '從方舟庫存加發配給表達誠意', '從方舟基地送一批補給過去表達誠意'),
          detail: by(help, '派登陸艇送 2 t 食物和 1 t 零件。', '從方舟基地的庫存撥出 2 t 食物和 1 t 零件。', '車隊從方舟基地運 2 t 食物和 1 t 零件過去。'), blocked: help.blocked, trust: 12,
          resolve: () => (help.send()
            ? by(help, '補給降落時，有人在登陸墊旁邊舉起了手寫的「謝謝」。', '加發的配給讓大家的晚餐豐盛了好幾天，有人在方舟艙門上貼了手寫的「謝謝」。', '車隊開進基地時，有人在路口舉起了手寫的「謝謝」。')
            : by(help, '登陸艇無法出發。', '方舟基地的庫存不夠。', '車隊無法出發。')),
        },
        {
          label: '親自通話，承諾優先處理他們的請求', detail: '他們的請求排到最前面。', trust: 6,
          resolve: () => {
            const q = g.state.requests ?? []
            const top = q.reduce((a, r) => Math.min(a, r.priority ?? 0), 0)
            for (const r of q) if (r.baseId === b.id) r.priority = top - 1
            return '你花了一個小時聽他們把話說完。承諾說出口了，接下來要看方舟做不做得到。'
          },
        },
        ...decree(g, 'rations', 'ample', {
          label: '放寬全殖民地的配給',
          also: () => { shiftTrust(g, b, 6, '放寬配給'); return `當天晚餐每個人的盤子都是滿的。有人說，這是他們到${g.planet.name}以來第一次吃飽。` },
        }),
        {
          label: '要求他們照常工作', detail: '不讓步。可能引發怠工。', trust: -8,
          resolve: () => {
            if (g.roll(0.5)) {
              g.addLaborMod(b, 0.5, 5, '怠工')
              return `「${b.name}」開始怠工，接下來五天幾乎只做維生必要的工作。`
            }
            return '大家回到崗位上，但沒有人再在通話裡開玩笑了。'
          },
        },
      ]
    },
  },
  {
    id: 'charter',
    art: 'people',
    // A grown outpost that feeds itself starts to want a say in its own affairs.
    weight: (g, b) => (levelOf(b) >= 3 && (b.okSols ?? 0) >= 60 && !b.charter && !b.ark && g.state.t >= (b.charterAskT ?? 0) && trustOf(b) >= 20 && trustOf(b) <= 85 ? 1.2 : 0),
    create: (g, b) => {
      const m = g.manager(b)
      return m ? { people: [m.id], vars: {} } : null
    },
    title: (_g, _ev, b) => `「${b.name}」提出自治請願`,
    text: (g, ev, b) => `${who(g, ev)}：「我們已經能自己養活自己，也比方舟更了解這片土地。希望指揮部承認「${b.name}」自治：蓋什麼、人手怎麼分配由我們決定，殖民地需要時我們仍然會支援。」`,
    options: (g, ev, b) => {
      const help = sendHelp(g, b, { parts: 3, food: 2 })
      return [
        {
          label: '同意自治', detail: '永久自治，工作效率更高；之後不能再改回直接指揮，要調用物資也要看他們的意願。', trust: 20,
          resolve: () => {
            b.charter = true
            b.auto = true
            b.askBuild = false
            return `「${b.name}」成為第一個自治的${levelOf(b) >= 4 ? '殖民鎮' : '基地'}。${nm(g, ev)}說：「我們不會讓方舟失望。」`
          },
        },
        {
          label: '談判：送物資，指揮權保留', detail: by(help, '派登陸艇送 3 t 零件和 2 t 食物，換取時間。', '撥出 3 t 零件和 2 t 食物，換取時間。', '車隊從方舟基地送 3 t 零件和 2 t 食物，換取時間。'), blocked: help.blocked, trust: 6,
          resolve: () => {
            if (!help.send()) return by(help, '登陸艇無法出發。', '方舟基地的庫存不夠。', '車隊無法出發。')
            b.charterAskT = g.state.t + 90 * g.solSeconds
            return '物資讓談判氣氛緩和下來。請願暫時擱置，但沒有撤回。'
          },
        },
        {
          label: '拒絕', detail: '指揮權不容讓。他們會很不高興，可能罷工。', trust: -18,
          resolve: () => {
            b.charterAskT = g.state.t + 120 * g.solSeconds
            if (g.roll(0.4)) {
              g.addLaborMod(b, 0.3, 4, '罷工')
              return `「${b.name}」宣布罷工四天，只維持生命維持系統運轉。`
            }
            return `${nm(g, ev)}沉默了很久，只回了一句「收到」。`
          },
        },
      ]
    },
  },
  {
    id: 'memorial',
    art: 'people',
    followOnly: true,
    weight: () => 0,
    reporter: 'manager',
    create: () => null,
    title: (g, ev) => `為${nm(g, ev)}追思`,
    text: (g, ev, b) => `「${b.name}」的大家想在基地旁邊為${nm(g, ev)}立一塊紀念碑，用的是當地的石頭和一小塊金屬銘牌。`,
    options: (g, ev, b) => [
      {
        label: '同意，用 1 t 金屬做銘牌', detail: '之後十天大家工作更有勁（+5%）。', blocked: b.stock.metals < 1 ? '基地金屬不到 1 t。' : '', trust: 4,
        resolve: () => {
          b.stock.metals -= 1
          g.addLaborMod(b, 1.05, 10, '追思')
          return `紀念碑立在「${b.name}」的登陸墊旁。上面刻著${nm(g, ev)}的名字和到達這顆星球的日子。`
        },
      },
      {
        label: '簡單追思就好', detail: '不花資源。',
        resolve: () => `大家在晚餐前默哀了一分鐘。`,
      },
    ],
  },
  {
    id: 'illness_after',
    art: 'medical',
    followOnly: true,
    weight: () => 0,
    reporter: (g, ev, b) => byRole(g, b, /醫/, ev.people),
    create: () => null,
    title: (g, ev) => `${nm(g, ev)}的後遺症`,
    text: (g, ev, b) => `${who(g, ev)}撐過了上次的肺部感染，但肺功能沒有完全恢復，重活做不了多久就喘。「${b.name}」的人說，要是當時有藥就好了。`,
    options: (g, ev, b) => {
      const med = sendHelp(g, b, { parts: 0.5, food: 0.5 })
      return [
        {
          label: by(med, '送復健設備和藥物下去', '動用方舟醫療艙的復健設備和藥物', '從方舟基地送復健設備和藥物過去'),
          detail: by(med, '派登陸艇送 1 t 醫療物資。', '從方舟基地的庫存撥出 1 t 醫療物資。', '車隊從方舟基地運 1 t 醫療物資過去。'), blocked: med.blocked, trust: med.via === 'here' ? 0 : 5,
          resolve: () => (med.send() ? `${nm(g, ev)}的呼吸慢慢順了，三週後回到原本的工作。` : by(med, '登陸艇無法出發。', '方舟基地的庫存不夠。', '車隊無法出發。')),
        },
        {
          label: '調去做輕鬆的工作', detail: '二十天內基地效率 −3%。',
          resolve: () => { g.addLaborMod(b, 0.97, 20, `${nm(g, ev)}調養`); return `${nm(g, ev)}改去管溫室的灌溉排程。` },
        },
      ]
    },
  },
  {
    id: 'dispute_after',
    art: 'people',
    followOnly: true,
    weight: () => 0,
    reporter: 'manager',
    create: () => null,
    title: (g, ev) => (ev.vars.good ? `${nm(g, ev, 0)}與${nm(g, ev, 1)}成了搭檔` : `${nm(g, ev, 0)}與${nm(g, ev, 1)}的舊怨又爆發了`),
    text: (g, ev, b) => ev.vars.good
      ? `上次調解之後，${who(g, ev, 0)}和${who(g, ev, 1)}反而開始一起排班。「${b.name}」的人說，現在是他們兩個在帶新人。`
      : `上次的衝突沒有真正解決。${who(g, ev, 0)}和${who(g, ev, 1)}今天在氣閘前又吵了起來，「${b.name}」的人已經分成兩邊。`,
    options: (g, ev, b) => ev.vars.good
      ? [{ label: '太好了', detail: '十天內效率 +10%。', trust: 2, resolve: () => { g.addLaborMod(b, 1.1, 10, '好搭檔'); return '兩人的小組成了基地裡效率最高的一組。' } }]
      : [
        {
          label: '把兩人排到不同班', detail: '五天內效率 −15%。',
          resolve: () => { g.addLaborMod(b, 0.85, 5, '重新排班'); return '兩人從此不在同一班。氣氛慢慢平靜下來。' },
        },
        {
          label: '讓管理者處理', detail: '不介入。結果難料。', trust: 1,
          resolve: () => {
            if (g.roll(0.5)) return `「${b.name}」的管理者讓兩人當面把話說開，總算翻篇了。`
            g.addLaborMod(b, 0.8, 10, '基地內部分裂')
            return '事情越鬧越大，接下來十天工作進度明顯落後。'
          },
        },
      ],
  },
)

// ── Ocean worlds ──────────────────────────────────────────────────────────

const rough = (g: Game, b: BaseState) => g.stormOver(b.col, b.row) || (g.tile(b.col, b.row).waveM ?? 0) > 3

EVENTS.push(
  {
    id: 'rogue_wave',
    art: 'storm',
    // Swells from different storms add up to one wave twice as high as the rest. It passes under, but runs up the columns: only a high sea gets that far.
    weight: (g, b) => (floats(g) && onDeck(g, b).length >= 2 && seaHs(g, b.col, b.row) >= 7 ? 4 : 0),
    create: (g, b) => {
      const x = victim(g, onDeck(g, b))
      const p = pickFor(g, b, FIXERS)
      const m = Math.round(Math.min(AIR_GAP_M / CREST - 1, drawWave(g, seaHs(g, b.col, b.row))))
      return x && p ? { people: [p.id], vars: { uid: x.uid, def: x.def, m } } : null
    },
    title: () => '瘋狗浪',
    text: (g, ev, b) => `幾個方向的湧浪疊在一起，一道約 ${ev.vars.m} 公尺高的浪毫無預警地撞上「${b.name}」。浪頭從甲板下掃過，水柱沿著立柱一路竄上甲板。${g.buildingDef(String(ev.vars.def)).name}的外殼被打凹，固定栓斷了一半。${who(g, ev)}問：要怎麼處理？`,
    options: (g, ev, b) => {
      const x = b.buildings.find(y => y.uid === ev.vars.uid)
      const name = g.buildingDef(String(ev.vars.def)).name
      return [
        {
          label: '馬上搶修', detail: '消耗 1.5 t 零件，兩天內建造人力減半。浪還很大，約 6% 機會有人被捲走。', blocked: b.stock.parts < 1.5 ? '基地零件不到 1.5 t。' : '', trust: 2,
          resolve: () => {
            b.stock.parts -= 1.5; g.addLaborMod(b, 0.5, 2, '海浪搶修')
            const p = alive(g, ev)
            if (p && g.roll(0.06)) {
              g.removePerson(p.id, '在甲板上搶修時被浪捲走')
              scheduleFollowup(g, b, 'memorial', 3 + g.random() * 4, [], { n0: nm(g, ev) })
              return `固定栓換到最後一根時，又一道浪沿著立柱竄上來。${name}保住了，${nm(g, ev)}的安全索斷了。`
            }
            return `${nm(g, ev)}帶人繫著安全索把固定栓一根根換掉，${name}保住了。` },
        },
        {
          label: '等浪小了再修', detail: `${name}停機 8 sol，沒有人冒險。`,
          resolve: () => { if (x) { x.broken = true; x.downUntil = g.state.t + g.solSeconds * 8 } return `甲板淨空，${name}先斷電。等浪平下來再修。` },
        },
        {
          label: '加裝擋浪牆', detail: `消耗 2 t 金屬與 2 t 聚合物，停機 4 sol。【長期影響】${name}從此加固，故障和災損都大幅減少。`,
          blocked: b.stock.metals < 2 || b.stock.polymers < 2 ? '基地材料不足。' : '', trust: 3,
          resolve: () => {
            b.stock.metals -= 2; b.stock.polymers -= 2
            reinforce(x)
            if (x) { x.broken = true; x.downUntil = g.state.t + g.solSeconds * 4 }
            return `${name}前面多了一道斜面擋浪牆，下一道浪會從上面翻過去。`
          },
        },
      ]
    },
  },
  {
    id: 'whirlpool',
    art: 'storm',
    // Tides squeezed over a shoal spin up eddies tens of metres across: nothing to a platform, deadly for a workboat.
    weight: (g, b) => (floats(g) && g.tile(b.col, b.row).whirl && b.adults >= 3 ? 3 : 0),
    create: (g, b) => {
      const p = pickFor(g, b, /駕駛|領航|技師|工程/)
      return p ? { people: [p.id], vars: {} } : null
    },
    reporter: (g, ev, b) => byRole(g, b, /通訊|領航|系統/, ev.people) ?? g.manager(b),
    title: () => '工作艇被捲進漩渦',
    text: (g, ev, b) => `大潮的水流翻過「${b.name}」旁的淺海山，捲出一個直徑四十公尺的漩渦。${who(g, ev)}駕駛的工作艇引擎進水，正被拖著打轉。漩渦吸不沉浮台，但小艇撐不了多久。`,
    options: (g, ev, b) => {
      const lose = () => {
        const p = alive(g, ev)
        if (p) g.removePerson(p.id, '被捲入漩渦')
        scheduleFollowup(g, b, 'memorial', 3 + g.random() * 4, [], { n0: nm(g, ev) })
      }
      return [
        {
          label: '派另一艘艇拋纜繩', detail: '九成機會把人救回來。兩天內建造人力 −20%。', trust: 4,
          resolve: () => {
            g.addLaborMod(b, 0.8, 2, '海上搜救')
            if (g.roll(0.1)) { lose(); return `纜繩兩次都沒有搭上。第三次拋出去的時候，水面上已經看不到${nm(g, ev)}的艇了。` }
            return `第二次拋出的纜繩搭上了。救援艇開足馬力斜著切出水流，把${nm(g, ev)}拖了回來。`
          },
        },
        {
          label: '要駕駛棄艇，用無人機投救生筏', detail: '損失 1 t 零件的工作艇，八成機會救回來。',
          blocked: b.stock.parts < 1 ? '基地零件不到 1 t。' : '',
          resolve: () => {
            b.stock.parts -= 1
            if (g.roll(0.2)) { lose(); return `救生筏在漩渦邊緣翻了。${nm(g, ev)}沒能抓住它。` }
            return `${nm(g, ev)}跳上救生筏，被水流甩到漩渦外側。艇沉了，人回來了。`
          },
        },
        {
          label: '指示順著水流等潮水轉弱', detail: '不派人冒險。六成五機會自己脫困。', trust: -3,
          resolve: () => {
            if (g.roll(0.35)) { lose(); return `潮水再過一小時才會轉弱。${nm(g, ev)}沒有等到。` }
            return `${nm(g, ev)}關掉引擎，讓艇跟著水流轉。四十分鐘後潮水轉弱，漩渦散了。`
          },
        },
      ]
    },
  },
  {
    id: 'pumice',
    art: 'discovery',
    // A submarine eruption can cover hundreds of square kilometres with floating stone for weeks.
    weight: (g, b) => (floats(g) && b.adults >= 2 && b.buildings.some(x => x.done && ['icemine', 'otec', 'reactor'].includes(x.def)) ? (g.tile(b.col, b.row).bed === 'ridge' ? 1.6 : 0.6) : 0),
    create: (g, b) => {
      const x = g.pickOne(b.buildings.filter(y => y.done && !y.broken && ['icemine', 'otec', 'reactor'].includes(y.def)))
      const p = pickFor(g, b, /地質|工程|技師/)
      return x && p ? { people: [p.id], vars: { uid: x.uid, def: x.def } } : null
    },
    title: () => '浮石漂滿海面',
    text: (g, ev, b) => `遠處的海底火山噴發，浮石像一張灰色的地毯，把「${b.name}」圍了起來。石頭正被吸進${g.buildingDef(String(ev.vars.def)).name}的進水口。${who(g, ev)}說，這東西很麻煩，但也是難得的玻璃纖維原料。`,
    options: (g, ev, b) => {
      const x = b.buildings.find(y => y.uid === ev.vars.uid)
      const name = g.buildingDef(String(ev.vars.def)).name
      return [
        {
          label: '拉攔油索圍起來清除', detail: '四天內建造人力 −30%，設施照常運轉。',
          resolve: () => { g.addLaborMod(b, 0.7, 4, '清除浮石'); return `大家用攔油索把浮石推開，守著進水口輪班了四天。` },
        },
        {
          label: '停機，把浮石撈起來用', detail: `${name}停機 5 sol，換來約 9 t 聚合物的替代纖維材料。`, trust: 1,
          resolve: () => { if (x) { x.broken = true; x.downUntil = g.state.t + g.solSeconds * 5 } b.stock.polymers += 9; return `浮石熔成了玻璃纖維，拿來補強浮筒和甲板，省下 9 t 聚合物。` },
        },
        {
          label: '照常運轉', detail: '不花人力。五成機會濾網堵死，停機 10 sol。',
          resolve: () => {
            if (g.roll(0.5)) { if (x) { x.broken = true; x.downUntil = g.state.t + g.solSeconds * 10 } return `濾網在半夜堵死，泵浦燒了。${name}要停上好一陣子。` }
            return `運氣不錯，風向變了，浮石兩天內就漂遠了。`
          },
        },
      ]
    },
  },
  {
    id: 'flooding',
    art: 'repair',
    weight: (g, b) => (floats(g) && b.adults >= 3 ? 0.8 + (rough(g, b) ? 1 : 0) + 0.15 * b.buildings.filter(x => x.def === 'subhab' && x.done).length : 0),
    create: (g, b) => {
      const p = pickFor(g, b, FIXERS)
      return p ? { people: [p.id], vars: {} } : null
    },
    title: () => '艙室進水',
    text: (g, ev, b) => `「${b.name}」三號立柱浮筒的感測器在半夜響了：焊縫裂開，海水正灌進來，甲板已經傾斜了兩度。${who(g, ev)}說，水密門還擋得住，但要快點決定。`,
    options: (g, ev, b) => [
      {
        label: '關水密門，人員撤出再抽水', detail: '消耗 1.5 t 零件，四天內建造人力 −40%，沒有人冒險。', blocked: b.stock.parts < 1.5 ? '基地零件不到 1.5 t。' : '', trust: 3,
        resolve: () => { b.stock.parts -= 1.5; g.addLaborMod(b, 0.6, 4, '浮筒抽水'); return `隔艙關上了。抽水機響了四天，浮筒慢慢浮回原來的高度。` },
      },
      {
        label: `讓${nm(g, ev)}下去從裡面焊`, detail: '消耗 0.5 t 零件，馬上解決。約 8% 機會出不來。', blocked: b.stock.parts < 0.5 ? '基地零件不到 0.5 t。' : '',
        resolve: () => {
          b.stock.parts -= 0.5
          if (g.roll(0.08)) {
            const p = alive(g, ev)
            if (p) g.removePerson(p.id, '在進水的浮筒裡罹難')
            scheduleFollowup(g, b, 'memorial', 3 + g.random() * 4, [], { n0: nm(g, ev) })
            return `裂縫補上了一半，第二道焊縫突然崩開。${nm(g, ev)}關上了身後的門，沒有出來。`
          }
          return `${nm(g, ev)}在齊腰深的水裡焊了四十分鐘，把裂縫封死了。`
        },
      },
      {
        label: '加裝雙層浮筒', detail: '消耗 3 t 金屬與 3 t 聚合物，六天內建造人力減半。【長期影響】三座設施從此加固。',
        blocked: b.stock.metals < 3 || b.stock.polymers < 3 ? '基地材料不足。' : '', trust: 4,
        resolve: () => {
          b.stock.metals -= 3; b.stock.polymers -= 3
          g.addLaborMod(b, 0.5, 6, '改裝浮筒')
          const list = b.buildings.filter(y => y.done && !y.hard && y.def !== 'outpost' && y.def !== 'arkhull')
          for (let i = 0; i < 3 && list.length; i++) reinforce(list.splice(Math.floor(g.random() * list.length), 1)[0])
          return `四根立柱都加了內殼，外層就算破了也沉不了。上面的設施也站得更穩。`
        },
      },
    ],
  },
  {
    id: 'sea_move',
    art: 'people',
    // The people who live there notice first that the water a little farther on is better.
    weight: (g, b) => (floats(g) && !moored(g, b) && !b.sea?.move && !b.sea?.adrift && b.adults >= 6 && g.state.t - b.founded > 40 * g.solSeconds
      && g.state.t - (b.sea?.askedT ?? -1e12) > 120 * g.solSeconds && betterSpot(g, b) ? 2 : 0),
    create: (g, b) => {
      const to = betterSpot(g, b)
      const m = pickFor(g, b, /領航|駕駛|地質/)
      return to && m && !movePlan(g, b, to.col, to.row).why ? { people: [m.id], vars: { col: to.col, row: to.row } } : null
    },
    title: () => '提議搬到更好的海域',
    text: (g, ev, b) => {
      const p = movePlan(g, b, Number(ev.vars.col), Number(ev.vars.row)), t = g.tileView(Number(ev.vars.col), Number(ev.vars.row)), h = g.tileView(b.col, b.row)
      const why = [
        (t.heat ?? 0) > (h.heat ?? 0) + 0.08 ? '海面更暖，溫差電廠發得更多' : '',
        (t.curMs ?? 0) < (h.curMs ?? 0) - 0.04 ? '海流更慢，定位更省電' : '',
        p.holdThere === 0 ? '海底夠淺，可以下錨，之後就不會再漂走，也不能再搬' : '',
      ].filter(Boolean).join('；')
      return `${who(g, ev)}看完這幾週的海況圖，提議讓「${b.name}」整座搬到 ${g.tileName(Number(ev.vars.col), Number(ev.vars.row))}，${Math.round(p.km)} km 外，約 ${Math.round(p.sols)} sol 的航程。${why ? `理由是：${why}。` : ''}路上大多數工廠要停工，登陸艇也不能降落。`
    },
    options: (g, ev, b) => {
      const col = Number(ev.vars.col), row = Number(ev.vars.row)
      const p = movePlan(g, b, col, row)
      const ask = () => { (b.sea ??= { ...seaPos(b) }).askedT = g.state.t }
      return [
        {
          label: '啟程', detail: `約 ${Math.round(p.sols)} sol，路上推進器用 ${Math.round(p.kw)} kW。${p.cut.length ? `會離開${p.cut.map(x => `「${x.name}」`).join('、')}的船隊航程。` : ''}${p.lost.length ? `有 ${p.lost.length} 片腹地會停機或移交。` : ''}`,
          blocked: p.why, trust: 3,
          resolve: () => { ask(); const r = startMove(g, b.id, col, row); return r.ok ? `冷水管收起來了，推進器把整座哨站緩緩推離原來的位置。` : r.msg },
        },
        { label: '留在原地', detail: '一段時間內不再提案。', resolve: () => { ask(); return `${nm(g, ev)}把海圖收了起來：「了解，等下一次機會。」` } },
      ]
    },
  },
)

// ── Everyday weather ──────────────────────────────────────────────────────

/** Weather in which someone outside can lose the way back. */
const BLINDING = new Set(['fog', 'gust', 'drift', 'dune', 'downpour', 'snow', 'hotwind', 'co2frost'])

EVENTS.push(
  {
    id: 'wx_lost',
    art: 'storm',
    weight: (g, b) => {
      const wx = weatherAt(g, b.col, b.row)
      return !g.terrain.ocean && g.peopleAt(b.id).length >= 3 && !wx.storm && BLINDING.has(wx.kind.id) && wx.k > 0.4 ? 5 : 0
    },
    create: (g, b) => {
      const p = pickFor(g, b, /地質|工程|技師|建造/)
      return p ? { people: [p.id], vars: { wx: weatherAt(g, b.col, b.row).kind.name } } : null
    },
    // The one who is out there can't report it.
    reporter: (g, ev, b) => byRole(g, b, /通訊|系統|領航/, ev.people) ?? (g.manager(b)?.id !== ev.people[0] ? g.manager(b) : byRole(g, b, /./, ev.people)),
    title: (g, ev) => `${nm(g, ev)}在${ev.vars.wx}中失聯`,
    text: (g, ev, b) => `${who(g, ev)}出艙檢查外圍的感測器，回程時${ev.vars.wx}忽然變重，能見度掉到幾公尺。最後一次定位在「${b.name}」外八百公尺，無線電只剩雜訊，維生包還有四小時。`,
    options: (g, ev, b) => {
      const lose = () => {
        const p = alive(g, ev)
        if (p) g.removePerson(p.id, `在${ev.vars.wx}中迷路`)
        scheduleFollowup(g, b, 'memorial', 3 + g.random() * 4, [], { n0: nm(g, ev) })
      }
      return [
        {
          label: '全員牽繩出去找', detail: '幾乎一定找得到人。三天內建造人力 −30%，搜索的人可能受傷。', trust: 5,
          resolve: () => {
            g.addLaborMod(b, 0.7, 3, '出動搜救')
            if (g.roll(0.2)) g.addLaborMod(b, 0.92, 8, '搜救受傷')
            if (g.roll(0.05)) { lose(); return `大家排成一列，一公尺一公尺地找。找到${nm(g, ev)}的時候，維生包已經空了。` }
            return `大家牽著繩排成一列往外走，兩小時後踢到了${nm(g, ev)}的靴子。人凍壞了，但還活著。`
          },
        },
        ...(b.robots >= 1 ? [{
          label: '派機器人去找', detail: '人不必冒險。八成五機會把人帶回來，機器人有兩成機會陷在外面。',
          resolve: () => {
            const robot = g.roll(0.2) ? g.pickOne(g.peopleAt(b.id, 'robot')) : undefined
            if (robot) g.removePerson(robot.id, `在${ev.vars.wx}中失去訊號`)
            if (g.roll(0.15)) { lose(); return `機器人靠熱影像搜了一整夜，還是晚了一步。${nm(g, ev)}沒能回來。` }
            return `機器人靠熱影像找到蹲在岩塊後面的${nm(g, ev)}，把人扶了回來。${robot ? `另一台 ${robot.name} 沒有跟上，再也沒有訊號。` : ''}`
          },
        }] : []),
        {
          label: '點亮所有燈，鳴信標等', detail: '不派人出去。七成機會自己走得回來。', trust: -2,
          resolve: () => {
            if (g.roll(0.3)) { lose(); return `燈亮了一整夜。天氣好轉後，大家在離氣閘不到兩百公尺的地方找到${nm(g, ev)}。` }
            return `三小時後有人敲氣閘的門。${nm(g, ev)}是一路追著信標的閃光走回來的。`
          },
        },
        ...decree(g, 'safety', 'strict', {
          label: '搜救，今後壞天氣一律不准單獨出艙', detail: '三天內建造人力 −30%。',
          also: () => { g.addLaborMod(b, 0.7, 3, '出動搜救'); return `${nm(g, ev)}被牽繩隊找了回來。從今天起，所有哨站出艙都要兩人一組、全程連線。` },
        }),
      ]
    },
  },
  {
    id: 'wx_cold',
    art: 'repair',
    weight: (g, b) => {
      const wx = weatherAt(g, b.col, b.row)
      return !wx.storm && wx.heat > 1.07 && b.buildings.some(x => x.done && !x.broken && x.def !== 'outpost') ? 4 : 0
    },
    create: (g, b) => {
      const x = victim(g, b.buildings.filter(y => y.done && !y.broken && y.def !== 'outpost' && !y.annex))
      const p = pickFor(g, b, FIXERS)
      return x && p ? { people: [p.id], vars: { uid: x.uid, def: x.def, c: Math.round(weatherAt(g, b.col, b.row).tempK - 273.15) } } : null
    },
    title: () => '寒潮凍住管線',
    text: (g, ev, b) => `「${b.name}」外面掉到 ${ev.vars.c} °C，比平常冷得多。${g.buildingDef(String(ev.vars.def)).name}的冷卻迴路流得越來越慢，${who(g, ev)}說再幾個小時就會整條凍死。`,
    options: (g, ev, b) => {
      const x = b.buildings.find(y => y.uid === ev.vars.uid)
      const name = g.buildingDef(String(ev.vars.def)).name
      return [
        {
          label: '纏伴熱線', detail: '消耗 0.8 t 零件，不停機。', blocked: b.stock.parts < 0.8 ? '基地零件不到 0.8 t。' : '',
          resolve: () => { b.stock.parts -= 0.8; return `${nm(g, ev)}帶人把整條迴路纏上伴熱線，流量慢慢回來了。` },
        },
        {
          label: '先停機、把管線排空', detail: `${name}停機 3 sol，不會損壞。`,
          resolve: () => { if (x) { x.broken = true; x.downUntil = g.state.t + g.solSeconds * 3 } return `${name}排空停機，等這波冷空氣過去再重新啟動。` },
        },
        {
          label: '照常運轉，賭它撐得過去', detail: '不花材料。四成機會管線凍裂，停機 9 sol。',
          resolve: () => {
            if (g.roll(0.4)) { if (x) { x.broken = true; x.downUntil = g.state.t + g.solSeconds * 9 } return `半夜一聲悶響，管線從中間裂開。${name}要停上一陣子。` }
            return `水溫在凍結邊緣撐了一夜。天亮後氣溫回升，${name}沒事。`
          },
        },
        {
          label: '全面換成抗凍管線', detail: '消耗 2 t 金屬與 1 t 零件，停機 3 sol。【長期影響】這座設施從此加固，故障和災損都大幅減少。',
          blocked: b.stock.metals < 2 || b.stock.parts < 1 ? '基地材料不足。' : '', trust: 3,
          resolve: () => {
            b.stock.metals -= 2; b.stock.parts -= 1
            reinforce(x)
            if (x) { x.broken = true; x.downUntil = g.state.t + g.solSeconds * 3 }
            return `${name}的管線換成雙層真空管。下次寒潮來，它會是最後一個結冰的。`
          },
        },
      ]
    },
  },
  {
    id: 'wx_fair',
    art: 'discovery',
    weight: (g, b) => {
      const wx = weatherAt(g, b.col, b.row)
      return !wx.storm && wx.kind.tone === 'good' && wx.work > 1 && b.adults >= 3 ? 0.8 : 0
    },
    create: (g, b) => {
      const m = g.manager(b)
      return m ? { people: [m.id], vars: { wx: weatherAt(g, b.col, b.row).kind.name } } : null
    },
    reporter: 'manager',
    title: () => '難得的好天氣',
    text: (g, ev, b) => `「${b.name}」這幾天天氣特別好（${ev.vars.wx}），預報還會再撐一陣子。${who(g, ev)}問：要趁現在做點什麼？`,
    options: (g, ev, b) => [
      {
        label: '全力趕工', detail: '三天內建造人力 +30%，大家會累。', trust: -2,
        resolve: () => { g.addLaborMod(b, 1.3, 3, '好天氣趕工'); return '所有能出艙的人都出去了，工地的燈連亮三天。' },
      },
      {
        label: '檢修戶外設施', detail: '消耗 1 t 零件，加固一座設施：故障和災損都大幅減少。',
        blocked: b.stock.parts < 1 ? '基地零件不到 1 t。' : !b.buildings.some(x => x.done && !x.broken && !x.hard && x.def !== 'outpost') ? '沒有需要加固的設施。' : '',
        resolve: () => {
          b.stock.parts -= 1
          const x = g.pickOne(b.buildings.filter(y => y.done && !y.broken && !y.hard && y.def !== 'outpost'))
          reinforce(x)
          return `${nm(g, ev)}帶隊把${x ? g.buildingDef(x.def).name : '設施'}從裡到外檢查了一遍，該鎖的鎖緊，該換的換掉。`
        },
      },
      {
        label: '放半天假', detail: '一天內建造人力 −20%，大家會記得。', trust: 5,
        resolve: () => { g.addLaborMod(b, 0.8, 1, '放假半天'); return '有人帶著摺疊椅出艙，坐在外面看了一下午的地平線。' },
      },
    ],
  },
)

const STOCK_LABEL: Record<string, string> = { metals: '金屬', polymers: '聚合物', parts: '零件', water: '水', food: '食物', oxygen: '氧氣', methalox: '甲烷液氧' }

/** The base's manager asks the player to approve a building (with alternatives). */
export function proposeBuilding(g: Game, b: BaseState, defId: string, why: string, alts: string[]): void {
  const s = g.state
  if (s.events?.some(e => e.baseId === b.id)) return
  const m = g.manager(b)
  s.events ??= []
  const ev: GameEvent = { id: s.nextId++, defId: 'proposal', baseId: b.id, t: s.t, people: m ? [m.id] : [], vars: { def: defId, why, alts: alts.join(',') } }
  if (m) ev.vars.n0 = m.name
  s.events.push(ev)
  g.interrupted = true
  g.onEvent('outpostEvent', ev)
}

/** The outpost has grown out of mission rations: its people ask for rules of their own. */
export function startReform(g: Game, b: BaseState): boolean {
  const s = g.state
  if (s.events?.some(e => e.baseId === b.id)) return false
  const m = g.manager(b)
  const lean = regimeLean(g, b)
  s.events ??= []
  const ev: GameEvent = { id: s.nextId++, defId: 'reform', baseId: b.id, t: s.t, people: m ? [m.id] : [], vars: { to: lean.id, why: lean.reasons.slice(0, 2).join('；') } }
  if (m) ev.vars.n0 = m.name
  s.events.push(ev)
  g.log('warn', `「${b.name}」提議改行${REGIMES[lean.id].name}。`)
  g.interrupted = true
  g.onEvent('outpostEvent', ev)
  return true
}

/** People here have watched a neighbour live better for long enough: a group asks to move. */
export function startMoveout(g: Game, b: BaseState): boolean {
  const s = g.state
  if (s.events?.some(e => e.baseId === b.id)) return false
  const p = movePull(g, b)
  if (!p) return false
  const asks = g.pickOne(g.peopleAt(b.id).filter(x => x.id !== g.manager(b)?.id)) ?? g.manager(b)
  s.events ??= []
  const ev: GameEvent = { id: s.nextId++, defId: 'moveout', baseId: b.id, t: s.t, people: asks ? [asks.id] : [], vars: { to: p.to.id, n: moverCount(b, p), why: p.why.join('；') } }
  if (asks) ev.vars.n0 = asks.name
  s.events.push(ev)
  g.log('warn', `「${b.name}」有 ${ev.vars.n} 人想搬去「${p.to.name}」。`)
  g.interrupted = true
  g.onEvent('outpostEvent', ev)
  return true
}

EVENTS.push(
  {
    id: 'moveout',
    art: 'people',
    weight: () => 0, // raised by the outpost itself (see sim/moving.ts)
    create: () => null,
    title: (g, ev) => `有人想搬去「${g.state.bases.find(x => x.id === ev.vars.to)?.name ?? '別的哨站'}」`,
    text: (g, ev, b) => `${who(g, ev)}代表 ${ev.vars.n} 個人來找你：「路已經通了，我們想搬過去。不是這裡的人不好，是日子不一樣。」他們的理由：${ev.vars.why}。「${b.name}」現在有 ${b.adults} 名成人。`,
    options: (g, ev, b) => {
      const to = g.state.bases.find(x => x.id === ev.vars.to)
      const n = Math.min(Number(ev.vars.n), b.adults - 1)
      const road = to && routeBetween(g, b.id, to.id)
      const help = sendHelp(g, b, { polymers: 2, metals: 1 })
      return [
        {
          label: '讓他們搬過去', trust: 4,
          detail: `${n} 人搭車隊出發，這裡少 ${n} 個人手，那邊多 ${n} 個。`,
          blocked: !to ? '那座哨站已經不在了。' : !road?.done ? '路線已經不通了。' : road.cut || routeCut(g, road) ? '路線目前被風暴切斷。' : '',
          resolve: () => {
            const r = migrate(g, b.id, to!.id, n, 0)
            b.pull = -2
            if (!r.ok) return `車隊沒能出發：${r.msg}`
            shiftTrust(g, to!, 2, '來了新鄰居')
            return `車隊開走的那天早上，食堂多煮了一鍋湯。有人在空出來的床位上留了一張紙條：「有空來玩。」`
          },
        },
        {
          label: '改善這裡的生活', trust: 6,
          detail: by(help, '派登陸艇送 2 t 聚合物和 1 t 金屬，', '撥出 2 t 聚合物和 1 t 金屬，', '車隊送 2 t 聚合物和 1 t 金屬，') + '讓他們做成生活物資。大家會留下來看看。',
          blocked: help.blocked,
          resolve: () => {
            if (!help.send()) return '這批材料沒能送出去。'
            if (help.via === 'here') { b.stock.polymers += 2; b.stock.metals += 1 }
            b.craft = (b.craft ?? 0) + 3
            b.pull = -2
            remember(g, b, 1, '上次有人想搬走，指揮部想辦法讓這裡變好')
            return `${nm(g, ev)}把申請單收了回去：「那就再看看吧。」`
          },
        },
        {
          label: '請他們留在崗位上', trust: -7, detail: '不花任何東西，但五天內建造人力 −8%。',
          resolve: () => {
            b.pull = -1.5
            g.addLaborMod(b, 0.92, 5, '不准搬走')
            remember(g, b, -1, '上次我們想搬走，指揮部不准')
            return '沒有人吵架。只是那天之後，有人把那座哨站的照片貼在了床頭。'
          },
        },
      ]
    },
  },
  {
    id: 'reform',
    art: 'people',
    reporter: 'manager',
    weight: () => 0, // raised by the outpost itself once it is ready
    create: () => null,
    title: (_g, ev, b) => `「${b.name}」提議改行${REGIMES[ev.vars.to as RegimeId].name}`,
    text: (g, ev, b) => {
      const to = ev.vars.to as RegimeId
      const say = to === 'wage' ? '大家早就在私下交換配給和夜班了。與其裝作沒看見，不如好好記帳：基本吃住照舊保障，工作另外領點數，想要的東西自己買。'
        : to === 'market' ? '我們已經自己管自己了。以後別的哨站要建材，請用生活物資來換；水、氧氣和糧食救急的時候，我們不收錢。'
          : '這裡離了誰都不行。我們不想算誰做得多，想自己商量怎麼分，有困難一起扛。'
      return `${who(g, ev)}：「${say}」「${b.name}」走到這一步的原因：${ev.vars.why}。`
    },
    options: (g, ev, b) => {
      const to = ev.vars.to as RegimeId
      const d = REGIMES[to]
      const out: EventOption[] = [{
        label: `同意改行${d.name}`, detail: `${d.pro}。${d.con}。`, trust: 10,
        resolve: () => {
          setRegime(g, b, to)
          remember(g, b, 1, '上次我們想自己決定怎麼分配，指揮部答應了')
          return d.paid ? `公布欄貼出第一張點數表，角落的房間成了小店，貨架還很空。${b.buildings.some(x => x.def === 'workshop') ? '' : '他們需要一座生活工坊。'}` : '當天的晚餐開成了第一次大會。吵了三個小時，最後大家一起洗了碗。'
        },
      }]
      if (d.paid) out.push({
        label: '同意，但要照舊支援其他哨站', detail: '他們會和以前一樣送出盈餘，也不收費；信任長期會低一些。',
        resolve: () => {
          setRegime(g, b, to, true)
          return `${nm(g, ev)}：「可以。但大家會記得這是條件，不是心意。」`
        },
      })
      out.push({
        label: '維持任務配給', detail: '信任下降，大約 75 sol 後他們會再提。',
        resolve: () => {
          refuseReform(g, b)
          remember(g, b, -1, '上次我們想自己決定怎麼分配，被指揮部擋了下來')
          return '公布欄上的提案被拿了下來。交換沒有停，只是改在熄燈以後。'
        },
      })
      return out
    },
  },
  {
    id: 'goods_short',
    art: 'people',
    reporter: 'manager',
    weight: (_g, b) => (regimeOf(b).paid && buyPower(b) < 0.45 && b.adults >= 10 ? 5 : 0),
    create: (g, b) => {
      const m = g.manager(b)
      return m ? { people: [m.id], vars: {} } : null
    },
    title: (_g, _ev, b) => `「${b.name}」有錢買不到東西`,
    text: (g, ev) => `${who(g, ev)}：「點數越發越多，貨架卻是空的。一雙新襪子的價錢這個月漲了三倍，有人開始問，那我們加班是為了什麼？」`,
    options: (g, ev, b) => {
      const help = sendHelp(g, b, { polymers: 2, metals: 1 })
      const hab = g.canBuild(b, 'workshop')
      return [
        {
          label: '優先蓋一座生活工坊', trust: 2, detail: hab ? `現在還不能動工（${hab.replace(/。$/, '')}），先排入計畫。` : '每 sol 約 0.06 t 生活物資，夠 150 人用。',
          resolve: () => {
            if (hab) { g.planBuilding(b.id, 'workshop'); return `生活工坊排進了計畫。${nm(g, ev)}把這件事寫在貨架旁邊。` }
            g.queueBuilding(b.id, 'workshop')
            return '生活工坊開工了。有人已經在討論第一批要做什麼。'
          },
        },
        {
          label: '撥一批材料讓他們自己做', detail: by(help, '派登陸艇送 2 t 聚合物和 1 t 金屬，', '撥出 2 t 聚合物和 1 t 金屬，', '車隊送 2 t 聚合物和 1 t 金屬，') + `做成的生活物資約夠用 ${Math.round(3 / Math.max(0.004, goodsDemand(b)))} sol。`,
          blocked: help.blocked, trust: 5,
          resolve: () => {
            if (!help.send()) return '這批材料沒能送出去。'
            // The ark base sets its own materials aside; elsewhere they arrive as cargo first.
            if (help.via === 'here') { b.stock.polymers += 2; b.stock.metals += 1 }
            b.craft = (b.craft ?? 0) + 3
            return '材料一到，縫紉機和列印機就會開工，貨架總算有盼頭了。'
          },
        },
        { label: '請大家再等等', detail: '不花任何東西。', trust: -6, resolve: () => `${nm(g, ev)}說會轉告，語氣不太樂觀。` },
        {
          label: '改回任務配給', detail: '取消點數，之後他們還是可能再提。', trust: -12,
          blocked: b.charter ? '自治哨站的規則由他們自己決定。' : '',
          resolve: () => { setRegime(g, b, 'ration'); b.drift = -2; return '點數一夜之間成了廢紙。沒有人鬧事，但那天的食堂特別安靜。' },
        },
      ]
    },
  },
)

const DEFS = new Map(EVENTS.map(e => [e.id, e]))
export const eventDef = (id: string): EventDef | undefined => DEFS.get(id)

/** For this long after an event, the same kind is unlikely at that outpost. */
const EVENT_REST_SOLS = 45

/** Roughly one event per base every ~15 sols, once the base has settled in. Called twice a sol. */
/** `checks`: how many half-sol check-ins this roll stands for (a base out of contact reports what happened since). */
export function maybeStartEvent(g: Game, b: BaseState, checks = 1): void {
  const s = g.state
  if (s.t - b.founded < 3 * g.solSeconds) return
  if (s.events?.some(e => e.baseId === b.id)) return
  if (!g.roll(1 - Math.pow(1 - 1 / 30, Math.max(1, Math.min(6, checks))))) return
  // Policies make some things likelier than others, and what just happened here doesn't come straight back.
  const pol = policyFx(g, b).events
  const again = (id: string) => { const t = b.evLast?.[id]; return t !== undefined && s.t - t < EVENT_REST_SOLS * g.solSeconds ? 0.15 : 1 }
  const options = EVENTS.map(e => ({ e, w: e.weight(g, b) * (pol[e.id] ?? 1) * again(e.id) })).filter(x => x.w > 0)
  const total = options.reduce((a, x) => a + x.w, 0)
  if (!total) return
  let r = g.random() * total
  for (const { e, w } of options) {
    if ((r -= w) > 0) continue
    const made = e.create(g, b)
    if (!made) return
    b.evLast = { ...b.evLast, [e.id]: s.t }
    s.events ??= []
    const ev: GameEvent = { id: s.nextId++, defId: e.id, baseId: b.id, t: s.t, ...made }
    ev.people.forEach((id, i) => { ev.vars[`n${i}`] = g.person(id)?.name ?? '' })
    s.events.push(ev)
    g.log('warn', `「${b.name}」：${e.title(g, ev, b)}。`)
    g.interrupted = true
    g.onEvent('outpostEvent', ev)
    return
  }
}

/** A follow-up that is due at this base becomes an event now. Returns true if one started. */
export function startFollowup(g: Game, b: BaseState): boolean {
  const s = g.state
  if (s.events?.some(e => e.baseId === b.id)) return false
  const f = (s.followups ?? []).find(x => x.baseId === b.id && x.t <= s.t)
  if (!f) return false
  s.followups = s.followups!.filter(x => x !== f)
  const def = eventDef(f.defId)
  // The people it was about must still be here (the dead are only remembered by name).
  if (!def || f.people.some(id => g.person(id)?.loc !== `b${b.id}`)) return false
  s.events ??= []
  const ev: GameEvent = { id: s.nextId++, defId: f.defId, baseId: b.id, t: s.t, people: [...f.people], vars: { ...f.vars } }
  s.events.push(ev)
  g.log('warn', `「${b.name}」：${def.title(g, ev, b)}。`)
  g.interrupted = true
  g.onEvent('outpostEvent', ev)
  return true
}

/** Apply the player's choice. Returns the outcome text. */
export function resolveEvent(g: Game, id: number, option: number): string {
  const s = g.state
  const ev = s.events?.find(e => e.id === id)
  if (!ev) return ''
  const b = s.bases.find(x => x.id === ev.baseId)
  const def = eventDef(ev.defId)
  s.events = s.events!.filter(e => e !== ev)
  if (!b || !def) return ''
  const opt = def.options(g, ev, b)[option]
  if (!opt || opt.blocked) return ''
  const before = trustOf(b)
  const title = def.title(g, ev, b)
  const out = opt.resolve()
  if (opt.trust) shiftTrust(g, b, opt.trust, `${title}：${opt.label}`)
  // People remember how the command answered when it mattered.
  const moved = trustOf(b) - before
  if (Math.abs(moved) >= 3 && ev.defId !== 'proposal') remember(g, b, moved, `上次${title}，方舟決定「${opt.label}」`, ev.people)
  g.log('info', `「${b.name}」${title} → ${opt.label}：${out}`)
  return out
}
