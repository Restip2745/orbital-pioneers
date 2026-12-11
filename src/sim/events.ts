import type { Game } from './game'
import type { BaseState, GameEvent, TransportPayload } from './state'
import type { Person } from './roster'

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
}

export interface EventDef {
  id: string
  /** Illustration key for the dialog. */
  art: 'medical' | 'repair' | 'discovery' | 'robot' | 'people' | 'flare' | 'impact' | 'build' | 'crowd'
  /** Relative likelihood at this base right now (0 = can't happen). */
  weight: (g: Game, b: BaseState) => number
  /** Pick the people and numbers involved; null if it doesn't fit after all. */
  create: (g: Game, b: BaseState) => Omit<GameEvent, 'id' | 'defId' | 'baseId' | 't'> | null
  title: (g: Game, ev: GameEvent, b: BaseState) => string
  text: (g: Game, ev: GameEvent, b: BaseState) => string
  options: (g: Game, ev: GameEvent, b: BaseState) => EventOption[]
}

// Names are also kept on the event, so the outcome text still works after someone dies.
const who = (g: Game, ev: GameEvent, i = 0): string => {
  const p = g.person(ev.people[i])
  return p ? `${p.name}（${p.role}）` : String(ev.vars[`n${i}`] ?? '一名隊員')
}
const nm = (g: Game, ev: GameEvent, i = 0): string => g.person(ev.people[i])?.name ?? String(ev.vars[`n${i}`] ?? '那名隊員')
const alive = (g: Game, ev: GameEvent, i = 0): Person | undefined => g.person(ev.people[i])

function payload(stock: TransportPayload['stock']): TransportPayload {
  return { colonists: 0, crew: 0, robots: 0, embryos: 0, stock, items: {} }
}

function sendHelp(g: Game, b: BaseState, stock: TransportPayload['stock']): { blocked: string; send: () => boolean } {
  const p = payload(stock)
  const blocked = g.transportCheck(b.id, p)
  return { blocked, send: () => g.transport(b.id, p).ok }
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
    text: (g, ev, b) => `${who(g, ev)}高燒不退，呼吸困難。「${b.name}」的醫療艙判斷可能是細粉塵引起的肺部感染，基地裡沒有對應的抗生素。`,
    options: (g, ev, b) => {
      const med = sendHelp(g, b, { parts: 0.5, food: 0.5 })
      const doc = g.peopleAt('ship').find(p => p.role === '船醫')
      return [
        {
          label: '從方舟送藥品下去', detail: '派登陸艇送 1 t 醫療物資，幾乎一定能治好。', blocked: med.blocked,
          resolve: () => (med.send() ? `醫療物資隨登陸艇送達，${nm(g, ev)}在三天後退燒。` : '登陸艇無法出發。'),
        },
        {
          label: doc ? `讓船醫${doc.name}隨艇下去` : '讓船醫隨艇下去', detail: '船醫會留在基地，之後基地的病號都能就地治療。',
          blocked: !doc ? '方舟號上沒有船醫了。' : med.blocked,
          resolve: () => {
            if (!doc || !med.send()) return '登陸艇無法出發。'
            g.movePerson(doc.id, b.id)
            return `船醫${doc.name}帶著藥品降落「${b.name}」，${nm(g, ev)}脫離險境。${doc.name}決定留下來當基地的醫生。`
          },
        },
        {
          label: '就地隔離治療', detail: '不動用方舟資源。約七成機會康復，期間基地人力下降。',
          resolve: () => {
            g.addLaborMod(b, 0.9, 5, `${nm(g, ev)}隔離治療`)
            const hasDoc = g.peopleAt(b.id).some(p => p.role.startsWith('醫師') || p.role === '船醫')
            if (g.roll(hasDoc ? 0.92 : 0.7)) return `${nm(g, ev)}撐過了最危險的一週，慢慢康復。${hasDoc ? '基地裡的醫師功不可沒。' : ''}`
            const p = alive(g, ev)
            if (p) g.removePerson(p.id, `在「${b.name}」病逝`)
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
      const bld = g.pickOne(b.buildings.filter(x => x.done && !x.broken && x.def !== 'outpost'))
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
        {
          label: '方舟緊急空投零件', detail: '派登陸艇送 2 t 零件，停機約 1 sol。', blocked: ship.blocked,
          resolve: () => {
            if (!ship.send()) return '登陸艇無法出發。'
            if (x) { x.broken = true; x.downUntil = g.state.t + g.solSeconds }
            return `零件在路上。${name}停機等待，到貨後就會修好。`
          },
        },
        {
          label: `讓${nm(g, ev)}拆舊件湊合`, detail: '不花零件，但九成機會只撐得住一陣子；一成機會出意外。',
          resolve: () => {
            if (g.roll(0.1)) {
              const p = alive(g, ev)
              if (p) g.removePerson(p.id, `在搶修${name}時發生意外`)
              if (x) { x.broken = true; x.downUntil = g.state.t + g.solSeconds * 5 }
              return `拆下的零件在加壓時爆裂……${nm(g, ev)}沒能活下來，${name}也停擺了。`
            }
            if (x) { x.broken = true; x.downUntil = g.state.t + g.solSeconds * 3 }
            return `${nm(g, ev)}用拆下來的舊件讓${name}勉強運轉，但三天後還是得停機大修。`
          },
        },
      ]
    },
  },
  {
    id: 'discovery',
    art: 'discovery',
    weight: (g, b) => (g.peopleAt(b.id).length >= 3 ? 2 : 0),
    create: (g, b) => {
      const p = g.pickOne(g.peopleAt(b.id).filter(x => /地質|工程/.test(x.role))) ?? g.pickOne(g.peopleAt(b.id))
      if (!p) return null
      const ice = g.roll(0.5)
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
    title: (g, ev) => `${nm(g, ev)} 行為異常`,
    text: (g, ev, b) => `${who(g, ev)}這兩天在「${b.name}」外圍反覆繞著同一塊岩石打轉，還把附近的工具排成一列。日誌顯示它的路徑規劃模組出現了奇怪的自我修改。`,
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
          if (g.roll(0.55)) { g.state.research += 10; return `原來${nm(g, ev)}在那塊岩石下偵測到異常的熱流。研究 +10。` }
          const x = g.pickOne(b.buildings.filter(y => y.done && !y.broken && y.def !== 'outpost'))
          if (x) x.broken = true
          return `${nm(g, ev)}半夜闖進${x ? g.buildingDef(x.def).name : '設備區'}，撞壞了控制櫃。`
        },
      },
    ],
  },
  {
    id: 'dispute',
    art: 'people',
    // Crowded quarters make quarrels far more likely.
    weight: (g, b) => (g.peopleAt(b.id).length >= 6 ? 2 + g.crowding(b) * 16 : 0),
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
        label: '增加口糧、放一天假', detail: '消耗 1.5 t 食物，之後十天士氣提升、效率 +10%。', blocked: b.stock.food < 1.5 ? '基地食物不到 1.5 t。' : '',
        resolve: () => { b.stock.food -= 1.5; g.addLaborMod(b, 1.1, 10, '士氣提振'); return '一頓像樣的晚餐讓大家冷靜下來。隔天工作效率明顯變好。' },
      },
      {
        label: '重新排班', detail: '五天內效率 −15%，問題解決。',
        resolve: () => { g.addLaborMod(b, 0.85, 5, '重新排班'); return `新的輪班表讓${nm(g, ev, 0)}與${nm(g, ev, 1)}不再同時上工，衝突平息。` },
      },
      {
        label: '由你從方舟親自調解', detail: '不花資源，但結果難料。',
        resolve: () => {
          if (g.roll(0.5)) return `你的通話讓兩人都退了一步。${nm(g, ev, 1)}主動調整了排班。`
          g.addLaborMod(b, 0.8, 8, '基地內部分裂')
          return '調解沒有用，基地分成兩派，接下來一週工作進度落後。'
        },
      },
    ],
  },
  {
    id: 'flare',
    art: 'flare',
    weight: (g, b) => (g.peopleAt(b.id).length >= 1 ? 1.5 : 0),
    create: (g, b) => {
      const p = g.pickOne(g.peopleAt(b.id))
      return p ? { people: [p.id], vars: {} } : null
    },
    title: () => '太陽閃焰警報',
    text: (g, ev, b) => `方舟號的太陽監測器偵測到一次 X 級閃焰，高能質子大約 12 小時後抵達。「${b.name}」的${who(g, ev)}詢問：要停工躲進屏蔽區嗎？`,
    options: (g, _ev, b) => [
      {
        label: '全員進屏蔽區', detail: '一天內幾乎停工，劑量不增加。',
        resolve: () => { g.addLaborMod(b, 0.1, 1, '閃焰避難'); return '所有人擠在覆土屏蔽下度過了一天。質子風暴過去了。' },
      },
      {
        label: '繼續工作', detail: '不停工，但每人平均多吸收約 40 mSv。',
        resolve: () => { b.dose += 40; return `工作照常進行。「${b.name}」的平均累積劑量增加了 40 mSv。` },
      },
    ],
  },
  {
    id: 'impact',
    art: 'impact',
    weight: (_g, b) => (b.buildings.filter(x => x.done && x.def !== 'outpost').length >= 3 ? 1 : 0),
    create: (g, b) => {
      const x = g.pickOne(b.buildings.filter(y => y.done && !y.broken && y.def !== 'outpost'))
      const p = g.pickOne(g.peopleAt(b.id))
      return x && p ? { people: [p.id], vars: { uid: x.uid, def: x.def } } : null
    },
    title: () => '微隕石撞擊',
    text: (g, ev, b) => `稀薄的大氣擋不住小隕石。一顆拳頭大的石塊擊穿了「${b.name}」${g.buildingDef(String(ev.vars.def)).name}的外殼，${who(g, ev)}正在現場評估損害。`,
    options: (g, ev, b) => {
      const x = b.buildings.find(y => y.uid === ev.vars.uid)
      const name = g.buildingDef(String(ev.vars.def)).name
      const ship = sendHelp(g, b, { parts: 3, polymers: 1 })
      return [
        {
          label: '用基地庫存修補', detail: '消耗 2 t 零件。', blocked: b.stock.parts < 2 ? '基地零件不到 2 t。' : '',
          resolve: () => { b.stock.parts -= 2; return `${nm(g, ev)}補好了破口，${name}繼續運轉。` },
        },
        {
          label: '請方舟送修補材料', detail: '派登陸艇送 4 t 材料，停機 2 sol。', blocked: ship.blocked,
          resolve: () => {
            if (!ship.send()) return '登陸艇無法出發。'
            if (x) { x.broken = true; x.downUntil = g.state.t + g.solSeconds * 2 }
            return `修補材料在路上，${name}暫時停機。`
          },
        },
        {
          label: '先封起來，之後再說', detail: `${name}停機 10 sol。`,
          resolve: () => { if (x) { x.broken = true; x.downUntil = g.state.t + g.solSeconds * 10 } return `${name}被封鎖，等有空再修。` },
        },
      ]
    },
  },
]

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
      return [
        {
          label: '全力趕工加蓋居住艙', detail: hab ? `材料不足（${hab}），先排入計畫並請方舟補料。` : '立刻開工，接下來五天大家輪班趕工（效率 +15%）。',
          resolve: () => {
            if (hab) { g.planBuilding(b.id, 'habitat'); return `居住艙已排入計畫，${nm(g, ev)}正在列材料清單給方舟。` }
            g.queueBuilding(b.id, 'habitat')
            g.addLaborMod(b, 1.15, 5, '趕工擴建')
            return '新的居住艙開工了，大家知道有盡頭，抱怨少了很多。'
          },
        },
        {
          label: `送 ${n} 人回方舟休眠`, detail: '派登陸艇接人，回到休眠艙等擴建完成。',
          blocked: g.landersFree() < 1 ? '沒有可用的登陸艇。' : '',
          resolve: () => {
            const r = g.sendToStasis(b.id, n)
            return r.ok ? `${n} 人回到方舟號休眠，「${b.name}」鬆了一口氣。` : r.msg
          },
        },
        {
          label: '先忍耐一下', detail: '十天內效率 −10%，衝突更容易發生。',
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
          label: '以後交給管理者決定', detail: '這座基地之後自行開工，不再逐項詢問（可在基地頁改回）。',
          resolve: () => { b.askBuild = false; return go(main)() },
        },
      ]
    },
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

const DEFS = new Map(EVENTS.map(e => [e.id, e]))
export const eventDef = (id: string): EventDef | undefined => DEFS.get(id)

/** Roughly one event per base every ~15 sols, once the base has settled in. Called twice a sol. */
/** `checks`: how many half-sol check-ins this roll stands for (a base out of contact reports what happened since). */
export function maybeStartEvent(g: Game, b: BaseState, checks = 1): void {
  const s = g.state
  if (s.t - b.founded < 3 * g.solSeconds) return
  if (s.events?.some(e => e.baseId === b.id)) return
  if (!g.roll(1 - Math.pow(1 - 1 / 30, Math.max(1, Math.min(6, checks))))) return
  const options = EVENTS.map(e => ({ e, w: e.weight(g, b) })).filter(x => x.w > 0)
  const total = options.reduce((a, x) => a + x.w, 0)
  if (!total) return
  let r = g.random() * total
  for (const { e, w } of options) {
    if ((r -= w) > 0) continue
    const made = e.create(g, b)
    if (!made) return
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
  const out = opt.resolve()
  g.log('info', `「${b.name}」${def.title(g, ev, b)} → ${opt.label}：${out}`)
  return out
}
