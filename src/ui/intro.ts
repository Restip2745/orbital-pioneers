/** What someone says when a feature opens (see sim/unlock.ts), and where to find it. */
import type { Game } from '../sim/game'
import { introducer, type FeatureId } from '../sim/unlock'
import { hasTelescope, impactsPerYear, smallest, thickAir } from '../sim/meteor'
import { moored } from '../sim/ocean'
import type { Person } from '../sim/roster'

export interface IntroView { title: string; say: string; points: string[]; where: string; who?: Person }

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))

/** How often, in Earth years. */
const oftenWords = (perYear: number) => (perYear >= 1.5 ? `平均每年（地球年）約${Math.round(perYear) === 2 ? '兩' : ` ${Math.round(perYear)} `}次` : `平均每 ${Math.max(1, Math.round(1 / perYear))} 個地球年`)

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
    case 'night': {
      const n = base?.rates.night
      const when = !n ? '太陽快要下山了' : n.up ? `再過 ${n.left.toFixed(0)} sol 太陽就要下山` : `太陽已經下山，還要 ${n.left.toFixed(0)} sol 才會回來`
      return {
        who, title: '長夜將至',
        say: `指揮官，${name}${when}。這一夜會有 ${(n?.nightSols ?? 14).toFixed(0)} sol，太陽能板一點電都不會有，得先想好維生的電從哪裡來。`,
        points: ['反應爐和前哨自己的核電源日夜都能發電。', '再生燃料電池站白天充電、夜裡放電，一座大約撐得起 20 個人過夜。', '夜裡優先供電給維生，工廠用剩下的電，沒有電就停到天亮。', '極區的高脊幾乎整天曬得到太陽，夜最短。'],
        where: '哨站「概況」分頁的「晝夜」卡片，以及地圖的「日照」圖層',
      }
    }
    case 'afloat': {
      const m = base && moored(g, base)
      return {
        who, title: '哨站浮在海上',
        say: m
          ? `指揮官，${name}底下的海底不到 3 公里深，已經下錨，不會漂走。但以後蓋在深海的哨站就不一樣了，那裡只能靠推進器頂住海流。`
          : `指揮官，${name}底下的海太深，錨抓不到底，現在全靠推進器頂著海流。只要有電，它就停得住；沒有電，它會跟著海流漂走。`,
        points: ['電力先供維生，再供定位，最後才給工廠。電不夠時，哨站會慢慢漂到別的海域。', '海流快一倍，定位用電就要八倍，所以選海流慢的地方很划算。', '漂浮的哨站可以整座搬走：避開氣旋，或搬到更暖、更平靜的海域。已經下錨的不能搬。', '海上沒有地，設施要站在甲板上，每座佔幾個甲板位置。位置用完就不能再蓋，每加蓋一座甲板模組，會多 5 個位置。'],
        where: '哨站「概況」分頁的「海況」卡片，以及地圖的「深度」和「海流」圖層',
      }
    }
    case 'telescope': if (thickAir(g)) return {
      who, title: '太空望遠鏡',
      say: '指揮官，地面上有人住了，我想多看著天空一點。這裡的大氣很厚，隕石大多在高空就燒光或炸開；我更想找的，是軌道離我們很近的小行星。',
      points: [
        '在方舟上造一座太空望遠鏡，就能巡天尋找小行星。等軌道船塢蓋好，還能派採礦船去開採。',
        '不是每顆星球附近都有合適的小行星，沒有的話我會直接告訴你。',
        '萬一真的有大塊隕石朝哨站來，20 公尺的約兩天前就能預警，50 公尺的約一週。',
      ],
      where: '「方舟」面板的「製造」分頁，「衛星」類',
    }
    return {
      who, title: '太空望遠鏡',
      say: `指揮官，地面上有人住了，我想多看著天空一點。這顆星球${oftenWords(impactsPerYear(g, smallest(g)))}，會有直徑 ${smallest(g)} 公尺以上的隕石落地。打中哨站的機會極小，但每個新坑都值得看。`,
      points: [
        '造一座太空望遠鏡，落點事先就算得出來，每個新隕石坑都能增加研究。直徑 100 公尺以上的坑，還會直接確認那個區域的地面資料。',
        '沒有望遠鏡時，小的新坑大多不會被發現。',
        '萬一真的有隕石朝哨站來，20 公尺的約兩天前就能預警，50 公尺的約一週，來得及掩蔽或撤離。',
      ],
      where: '「方舟」面板的「製造」分頁，「衛星」類',
    }
    case 'mining': return {
      who, title: '小行星採礦',
      say: `指揮官，船塢除了第二艘方舟，也能造核動力採礦船。附近如果有軌道很近的小行星，機器人可以在那裡切割礦石，裝進有信標的箱子彈射回來，由我們在軌道上接收。`,
      points: [
        hasTelescope(g) ? '我會用太空望遠鏡找一遍。不是每顆星球附近都有合適的，沒有的話我會直接告訴你。' : '要先有太空望遠鏡，我才能尋找。不是每顆星球附近都有合適的。',
        '軌道越近越省力，但發射窗口越少，常常好幾年才一次。錯過就要等下一次。',
        '這是一筆慢而大的投資：從派船到第一批礦入軌，通常要兩三年。一批石質礦約能煉出 200 t 金屬。',
        '萬一有一百公尺以上的隕石朝哨站來，採礦船也能去推開它。這種事極少見。',
      ],
      where: '「方舟」面板的「採礦」分頁',
    }
    case 'network': if (g.terrain.ocean) return {
      who, title: '哨站之間的航線',
      say: `${name}已經站穩了，附近不再只有一座哨站。海本身就是路，只要排好航線，兩邊的船隊就能互相補給。`,
      points: ['開航線不花建材，馬上就能通航。', '船隊會自動把物資送到缺的一端，人員也能遷移，氣旋來時會暫時中斷。', '哨站漂走或搬遷時，航線會跟著變長。超過 1,500 km 就暫停，靠近後自動恢復。'],
      where: '哨站面板的「網路」分頁',
    }; else return {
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
