// Writes one Gemini prompt per wanted image into assets/: c001_f_cn_cmd_base.txt for the
// image c001_f_cn_cmd_base.png, and so on for _blink and _talk1-3.
// Usage: node scripts/portrait-prompts.mjs [rosterFile] [outDir]
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const rosterFile = process.argv[2] ?? join(root, 'scripts/portrait-roster.json')
const outDir = process.argv[3] ?? join(root, 'assets')

const CULTURE = {
  cn: 'East Asian (Chinese)', jp: 'East Asian (Japanese)', kr: 'East Asian (Korean)', sl: 'Eastern European (Slavic)',
  la: 'Latin American', sa: 'South Asian', me: 'Middle Eastern', af: 'African', we: 'Western European',
}
const DEPT = {
  cmd: { name: 'Command', colour: 'gold #E8C35A' },
  eng: { name: 'Engineering', colour: 'orange #FF9A3C' },
  med: { name: 'Medical', colour: 'teal #5EE8C8' },
  geo: { name: 'Geology', colour: 'ochre #C9A274' },
  sec: { name: 'Security', colour: 'red #FF5F5F' },
  log: { name: 'Logistics', colour: 'blue #6FB6FF' },
}
const TEMPLATE = 'portrait-template-1024.png'

const LAYOUT = `Use the attached template image (${TEMPLATE}) only as a layout guide: match its framing, head size and the eye, mouth and chin positions exactly (eyes at about x 438 and 590, y 524; mouth at x 512, y 656; chin at y 727; shoulders touching the bottom edge), but do not draw the guide lines, labels or the grey mannequin.`
const LAYOUT_R = `Use the attached template image (${TEMPLATE}) only as a layout guide: match its framing and head size (head centred at x 512, face screen around y 500 to 700, shoulders touching the bottom edge), but do not draw the guide lines, labels or the grey mannequin.`
const BG = 'Background: a completely flat solid magenta #FF00FF, nothing else. Do not use magenta anywhere on the character. No text, no logo, no watermark, no frame, no border.'
const KEEP = 'Keep everything else exactly the same: same pixels for hair, face, clothes, background, position, framing, lighting and colours.'
const KEEP_R = 'Keep everything else exactly the same: same pixels for the head, body, paint, markings, background, position, framing, lighting and colours.'

function human(c) {
  const d = DEPT[c.dept]
  const who = c.sex === 'f' ? 'woman' : 'man'
  return `${LAYOUT}

Create a 1024x1024 front-facing bust portrait of an adult ${who}, ${c.age}, ${CULTURE[c.culture]}, crew member of a hard sci-fi space colony, ${d.name} department (${c.role}).

Style: Japanese anime illustration with realistic adult proportions, clean confident line art, cel shading with hard-edged shadows, single key light from the upper left at 45 degrees, subtle cool rim light on the right edge. Detailed eyes with upper-lid shadow and two highlights, small natural nose and mouth, defined jawline and neck. Hair drawn as layered flowing locks with a glossy highlight band.

Character: ${c.hair}, ${c.eyes}, ${c.features}.
Outfit: ${c.outfit}, with a ${d.colour} department stripe on the shoulders, zipper and panel seams, chest ID plate. Accessory: ${c.accessory}.

Expression: calm and neutral, eyes open, mouth closed, looking straight at the viewer, head level, shoulders square and touching the bottom edge.

${BG}
`
}

const kao = (f) => f.join('')

function robot(c) {
  const d = DEPT[c.dept]
  return `${LAYOUT_R}

Create a 1024x1024 front-facing bust portrait of a ${c.model} for a hard sci-fi space colony, ${d.name} department. Industrial hard-surface design: ${c.head}; panel seams, rivets, ${c.paint} paint with light wear and scratches, a ${d.colour} department stripe, stencilled tactical number "${c.code}". The face is a recessed dark display screen showing a glowing ${c.glow} kaomoji face ${kao(c.face)} drawn large and centred on the screen, eyes open, mouth neutral.

Style: Japanese anime mecha illustration, clean line art, cel shading with hard-edged shadows, key light from the upper left at 45 degrees.

${BG.replace('on the character', 'on the robot').replace('No text,', `No text other than the stencil number "${c.code}",`)}
`
}

const MOUTH = {
  talk1: 'the mouth slightly open, as if saying "ee"; lips parted a little, teeth barely visible',
  talk2: 'the mouth open wide, as if saying "ah"; the jaw and chin drop very slightly',
  talk3: 'the mouth in a small rounded open shape, as if saying "oh"',
}

function variant(c, frame, base) {
  const head = `Edit the attached image (${base}). ${c.sex === 'r' ? KEEP_R : KEEP}`
  if (c.sex !== 'r') {
    if (frame === 'blink') return `${head} Only change the eyes: both eyes gently closed, as in a natural blink, with the upper lashes resting on the lower lid. Do not change the eyebrows.\n`
    return `${head} Only change the mouth: ${MOUTH[frame]}. Do not change the eyes or eyebrows.\n`
  }
  const [l, e1, m, e2, r] = c.face
  if (frame === 'blink') return `${head} Only change the kaomoji on the display screen: ${kao(c.face)} becomes ${l}${c.blink[0]}${m}${c.blink[1]}${r} (the eyes become closed). Same glow colour, size and position.\n`
  const i = { talk1: 0, talk2: 1, talk3: 2 }[frame]
  return `${head} Only change the kaomoji on the display screen: ${kao(c.face)} becomes ${l}${e1}${c.talk[i]}${e2}${r} (only the mouth symbol changes). Same glow colour, size and position.\n`
}

const README = `Orbital Dawn 頭像素材（給 Gemini）

每個 .txt 是一張圖的提示詞，產出的圖片請用同一個檔名、副檔名改成 .png 存在這個資料夾。
例如 c001_f_cn_cmd_base.txt -> c001_f_cn_cmd_base.png

順序：
1. 先做 _base：把 ${TEMPLATE} 和 _base.txt 的內容一起交給 Gemini。
2. 再做 _blink、_talk1、_talk2、_talk3：每次附上該角色的 _base.png，貼上對應 txt 的內容，一次改一張。
3. 變化圖若改到眼睛或嘴巴以外的地方，請重做那一張。

規格：1024 x 1024 PNG，背景純洋紅 #FF00FF。
要加角色：編輯 scripts/portrait-roster.json，再執行 node scripts/portrait-prompts.mjs。
`

const roster = JSON.parse(readFileSync(rosterFile, 'utf8')).characters
mkdirSync(outDir, { recursive: true })
let n = 0
for (const c of roster) {
  const stem = `${c.id}_${c.sex}_${c.culture}_${c.dept}`
  const base = `${stem}_base.png`
  writeFileSync(join(outDir, `${stem}_base.txt`), c.sex === 'r' ? robot(c) : human(c))
  for (const frame of ['blink', 'talk1', 'talk2', 'talk3']) writeFileSync(join(outDir, `${stem}_${frame}.txt`), variant(c, frame, base))
  n += 5
}
const tpl = join(root, 'docs/portrait', TEMPLATE)
if (existsSync(tpl)) copyFileSync(tpl, join(outDir, TEMPLATE))
writeFileSync(join(outDir, 'README-portraits.txt'), README)
console.log(`${n} prompts for ${roster.length} characters written to ${outDir}`)
