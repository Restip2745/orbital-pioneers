import * as THREE from 'three'
import { EMOTES, GLYPH_FONT } from '../../../portrait/robot'

/** The robot's screen: the same glyph face its portrait shows, blinking and talking. */
export class RobotFace {
  readonly texture: THREE.CanvasTexture
  private ctx: CanvasRenderingContext2D
  private shown = ''
  constructor(private glow: string, private emote: number) {
    const c = document.createElement('canvas')
    c.width = c.height = 512
    this.ctx = c.getContext('2d')!
    this.texture = new THREE.CanvasTexture(c)
    this.texture.flipY = false
    this.texture.colorSpace = THREE.SRGBColorSpace
    this.texture.anisotropy = 8
    this.show(false, 0)
  }

  /** `mouth` is the frame of speech, 0 when silent. */
  show(shut: boolean, mouth: number): void {
    const key = `${shut}|${mouth}`
    if (key === this.shown) return
    this.shown = key
    const x = this.ctx, e = EMOTES[this.emote % EMOTES.length], k = 86, cx = 256, cy = 226
    x.fillStyle = '#000'
    x.fillRect(0, 0, 512, 512)
    const halo = x.createRadialGradient(cx, cy + 20, 10, cx, cy + 20, 230)
    halo.addColorStop(0, `${this.glow}2a`)
    halo.addColorStop(1, `${this.glow}00`)
    x.fillStyle = halo
    x.fillRect(0, 0, 512, 512)
    x.textAlign = 'center'
    x.fillStyle = this.glow
    x.shadowColor = this.glow
    const put = (ch: string, slot: number, size = k, dy = 0) => {
      x.font = `700 ${size}px ${GLYPH_FONT}`
      for (const blur of [22, 0]) { x.shadowBlur = blur; x.fillText(ch, cx + slot * k * 0.82, cy + size * 0.36 + dy) }
    }
    put(e.b[0], -2.15, k * 1.05)
    put(e.b[1], 2.15, k * 1.05)
    const eyes = shut ? e.shut : e.e
    put(eyes[0], -1.1)
    put(eyes[1], 1.1)
    put(e.m[mouth % e.m.length], 0, mouth === 2 ? k * 1.1 : k, mouth ? k * 0.3 : 0)
    // Fine scan lines, as on any cheap tough panel.
    x.shadowBlur = 0
    x.fillStyle = 'rgba(0,0,0,.28)'
    for (let y = 0; y < 512; y += 4) x.fillRect(0, y, 512, 1.4)
    this.texture.needsUpdate = true
  }

  dispose(): void { this.texture.dispose() }
}
