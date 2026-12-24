/** What someone says when a feature opens (see sim/unlock.ts), and where to find it. */
import type { Game } from '../sim/game'
import { introducer, type FeatureId } from '../sim/unlock'
import type { Person } from '../sim/roster'

export interface IntroView { title: string; say: string; points: string[]; where: string; who?: Person }

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))

export function introView(g: Game, id: Exclude<FeatureId, 'lift'>): IntroView {
  const { who, base } = introducer(g, id)
  const name = `「${esc(base?.name ?? '哨站')}」`
  switch (id) {
    case 'requests': return {
      who, title: '哨站請求',
      say: `指揮官，${name}已經和我們連上線。他們缺材料、缺人手時會向方舟提出請求，我會整理成清單，等你決定。`,
      points: ['每一筆請求都會說明原因，你可以答應、調整內容或拒絕。', '同時有好幾筆時，用 ▲▼ 排定先後。', '清單下面看得到哪些哨站正在通聯，失聯的要等方舟過頂才能回報。'],
      where: '「方舟」面板的「請求」分頁',
    }
    case 'policy': return {
      who, title: '全殖民地方針',
      say: `地面上已經有 ${g.groundPopulation()} 人，不能再靠每座哨站各自拿主意。工時、配給、檢修和機器人該怎麼安排，請你定一個原則。`,
      points: ['每一種方針都有好處和代價，對所有哨站生效。', '不改就維持現在的做法，不會有壞處。', '改過的項目要等 15 sol 才能再改。'],
      where: '「方舟」面板的「方針」分頁',
    }
    case 'sharing': return {
      who, title: '哨站的分配方式',
      say: `我們這裡一直是任務配給，領多少都由指揮部定。現在人多了，大家開始談該怎麼分才公平。等人手和存糧足夠，${name}會正式向你提議。`,
      points: ['依各自的處境，哨站可能走向共同配給、薪資制，自治後也可能自由交易。', '提議來的時候，你可以同意、談條件或拒絕。', '不管怎麼分，空氣、水、基本糧食和床位都有保障。'],
      where: '哨站「概況」分頁的「分配方式」',
    }
    case 'network': return {
      who, title: '哨站之間的路線',
      say: `${name}已經站穩了，附近不再只有一座哨站。只要修一條路，兩邊就能互相補給，不必每次都等登陸艇。`,
      points: ['通車後，車隊會自動把物資送到缺的一端。', '路線也能讓人員遷移，沙塵暴時會暫時中斷。', '距離太遠修不了路時，可以改用登陸艇空運。'],
      where: '哨站面板的「網路」分頁',
    }
  }
}

export function introBody(v: IntroView): string {
  return `<ul class="steps">${v.points.map(p => `<li>${p}</li>`).join('')}</ul><div class="hint">之後在${v.where}就能找到。</div>`
}
