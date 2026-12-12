// Phase 2 part layers: writes one Gemini prompt per wanted image into assets/parts/.
// Every part is an edit of the master image of its sex (p_f_master_base / p_m_master_base),
// so all parts line up; the pipeline keeps only the pixels each edit changed.
// Usage: node scripts/portrait-parts-prompts.mjs [partsFile] [outDir]
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const P = JSON.parse(readFileSync(process.argv[2] ?? join(root, 'scripts/portrait-parts.json'), 'utf8'))
const outDir = process.argv[3] ?? join(root, 'assets/parts')
const TEMPLATE = 'portrait-template-1024.png'

const LAYOUT = `Use the attached template image (${TEMPLATE}) only as a layout guide: match its framing, head size and the eye, mouth and chin positions exactly (eyes at about x 438 and 590, y 524; mouth at x 512, y 656; chin at y 727; shoulders touching the bottom edge), but do not draw the guide lines, labels or the grey mannequin.`
const STYLE = 'Style: Japanese anime illustration with realistic adult proportions, clean confident line art, cel shading with hard-edged shadows, single key light from the upper left at 45 degrees, subtle cool rim light on the right edge. Detailed eyes with upper-lid shadow and two highlights, small natural nose and mouth, defined jawline and neck.'
const BG = 'Background: a completely flat solid magenta #FF00FF, nothing else. Do not use magenta anywhere on the character. No text, no logo, no watermark, no frame, no border.'
const KEEP = 'Keep everything else exactly the same: same pixels for the face, head shape, skin, clothes, background, position, framing, lighting and colours.'
const MOUTH = {
  talk1: 'the mouth slightly open, as if saying "ee"; lips parted a little, teeth barely visible',
  talk2: 'the mouth open wide, as if saying "ah"; the jaw and chin drop very slightly',
  talk3: 'the mouth in a small rounded open shape, as if saying "oh"',
}
const BLINK = 'Only change the eyes: both eyes gently closed, as in a natural blink, with the upper lashes resting on the lower lid. Do not change the eyebrows.'

const files = {}
const master = (s) => `p_${s}_master_base.png`
const edit = (src, what) => `Edit the attached image (${src}). ${what}\n`

for (const [s, x] of Object.entries(P.sexes)) {
  files[`p_${s}_master_base`] = `${LAYOUT}

Create a 1024x1024 front-facing bust portrait of an adult ${x.who}, ${x.age}, with ${x.build}. This is a neutral MASTER figure that hair, eyes, clothes and accessories will later be drawn onto, so keep it plain:
- completely bald, smooth round scalp with no hair, no stubble and no hair shadow; ears fully visible
- light neutral beige skin, no make-up, no blemishes, no age lines
- natural almond eyes with dark brown irises and simple medium eyebrows
- a plain mid-grey high-collar bodysuit with no seams, no stripes, no logo and no accessories
- calm and neutral expression, eyes open, mouth closed, looking straight at the viewer, head level, shoulders square and touching the bottom edge

${STYLE}

${BG}
`
  files[`p_${s}_master_blink`] = edit(master(s), `${KEEP} ${BLINK}`)
  for (const f of ['talk1', 'talk2', 'talk3']) files[`p_${s}_master_${f}`] = edit(master(s), `${KEEP} Only change the mouth: ${MOUTH[f]}. Do not change the eyes or eyebrows.`)

  for (const [k, d] of Object.entries(P.hair[s] ?? {}))
    files[`p_${s}_hair_${k}`] = edit(master(s), `Only add hair to the bald head: ${d}. Draw the hair in a plain neutral mid grey with dark grey shadows and a light grey highlight band, with no colour tint at all (it will be recoloured later). Hair may cover the forehead and ears where the style needs it. ${KEEP} Do not change the eyes, eyebrows, nose, mouth or the bodysuit.`)

  for (const [k, d] of Object.entries(P.eyes[s] ?? {})) {
    files[`p_${s}_eyes_${k}_open`] = edit(master(s), `Only redraw the eyes and eyebrows: ${d}, dark brown irises, eyes open looking straight at the viewer, in exactly the same position and size as before. ${KEEP} Do not change the nose, mouth, head or bodysuit.`)
    files[`p_${s}_eyes_${k}_blink`] = edit(`p_${s}_eyes_${k}_open.png`, `${KEEP} ${BLINK}`)
  }

  for (const [k, d] of Object.entries(P.face[s] ?? {}))
    files[`p_${s}_face_${k}`] = edit(master(s), `Only add ${d}. Same skin colour. ${KEEP} Do not change the eyes, eyebrows, nose shape or mouth.`)

  for (const [k, d] of Object.entries(P.beard?.[s] ?? {}))
    files[`p_${s}_beard_${k}`] = edit(master(s), `Only add facial hair: ${d}. Draw it in plain neutral grey with no colour tint (it will be recoloured to match the hair). ${KEEP} Do not change the eyes, eyebrows, nose, mouth shape, head or bodysuit.`)

  for (const [k, d] of Object.entries(P.outfit ?? {}))
    files[`p_${s}_outfit_${k}`] = edit(master(s), `Only replace the plain grey bodysuit with ${d}, zipper and panel seams, chest ID plate. The collar stays at the same height on the neck. ${KEEP} Do not change the head, face or neck above the collar.`)

  for (const [k, d] of Object.entries(P.acc ?? {}))
    files[`p_${s}_acc_${k}`] = edit(master(s), `Only add ${d}. ${KEEP} Do not change the eyes, eyebrows, face or bodysuit.`)
}

const README = `Orbital Dawn 頭像部件測試（完整部件分層）

原理：每個性別先畫一張「母版」（光頭、素臉、灰色緊身衣），
之後所有部件（髮型、眼睛、皺紋、制服、配件）都是「修改這張母版」得到的。
程式只取每張圖跟母版不同的地方，就能疊成新角色，位置自然對齊。

順序：
1. p_f_master_base.txt、p_m_master_base.txt：附上 ${TEMPLATE}，產生母版。
2. 其餘每一張：附上該性別的母版 png，貼上 txt 內容，一次改一張。
   例外：p_x_eyes_某某_blink 要附上對應的 p_x_eyes_某某_open png。
3. 頭髮請保持灰色（程式會換髮色），皮膚保持母版的顏色（程式會換膚色）。
4. 如果 Gemini 改到不該改的地方（例如加頭髮時連臉都改了），請重做那張。

存檔：跟 txt 同名，存成 jpeg 或 png 都可以。
這批共 ${Object.keys(files).length} 張，男女各 ${Object.keys(files).length / 2} 張。
`

mkdirSync(outDir, { recursive: true })
for (const [k, v] of Object.entries(files)) writeFileSync(join(outDir, `${k}.txt`), v)
writeFileSync(join(outDir, 'README-parts.txt'), README)
const tpl = join(root, 'docs/portrait', TEMPLATE)
if (existsSync(tpl)) copyFileSync(tpl, join(outDir, TEMPLATE))
console.log(`${Object.keys(files).length} part prompts written to ${outDir}`)
