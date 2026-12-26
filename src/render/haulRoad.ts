/**
 * The last few kilometres of a haul road at one end: where the trucks load,
 * the way out over the site's own relief (round the steep ground, not over it)
 * and on across the open planet to where a truck is too small to see.
 *
 * Everything is in the site group's frame: building units (60 m), +Y up.
 */
import * as THREE from 'three'

const UNIT_M = 60
/** The way out is planned closely this far from the middle, building units; beyond, on a coarser grid. */
const REACH = 48
const COARSE = 2
const FINE = 0.5
/** Loose rocks lie this far out at most, building units. */
const ROCKS = 14
/** The road is drawn this far out, metres from the site's centre. */
export const ROAD_END_M = 9000
const HALF_W = 0.14
const LIFT = 0.012
/** Trucks keep this far right of the middle. */
const LANE = 0.07
const APRON_R = 0.95
/** Turning circles on the loading ground: trucks wait side by side on them. */
const BAYS = [0.28, 0.5, 0.72]

export interface RoadSite {
  /** Drawn ground height at a point. */
  ground(x: number, z: number): number
  /** The point of the planet's surface `m` metres along the way to the other end. */
  away(m: number): THREE.Vector3
  /** Building centres, and how much clear space the middle needs (a landed ark). */
  buildings: { x: number; z: number }[]
  core: number
  /** By air: a landing ground and a line above the terrain, no road. */
  air: boolean
  /** Out at sea there is no ground to land on: cargo is winched from the hover. */
  sea: boolean
  /** The loading ground is a deck over the sea, drawn by whoever asks for the road. */
  deck?: boolean
}

export interface RoadPose { pos: THREE.Vector3; dir: THREE.Vector3; up: THREE.Vector3 }

export class HaulRoad {
  /** The middle line from the loading ground outward, and the distance along it. */
  private pts: THREE.Vector3[] = []
  private cum: number[] = []
  /** Length drawn, metres. */
  readonly length: number
  readonly meshes: THREE.Mesh[] = []
  /** Middle of the loading ground. */
  readonly apron: THREE.Vector3
  private readonly out0: THREE.Vector3
  /** The outermost building on this side: where the lane to the loading ground starts. */
  readonly edge: THREE.Vector2

  constructor(private readonly site: RoadSite, roadMat: THREE.Material, apronMat: THREE.Material) {
    const exit = site.away(ROAD_END_M)
    const dir = new THREE.Vector2(exit.x, exit.z).normalize()
    const edge = this.edge = outermost(site.buildings, dir)
    const at = this.loadingGround(edge, dir)
    this.apron = new THREE.Vector3(at.x, site.ground(at.x, at.y), at.y)
    const line = site.air ? [at.clone(), new THREE.Vector2(exit.x, exit.z)] : this.route(at, new THREE.Vector2(exit.x, exit.z))
    this.lay(line)
    if (site.air) this.liftOff()
    this.length = this.cum[this.cum.length - 1] * UNIT_M
    this.out0 = this.pts[Math.min(8, this.pts.length - 1)].clone().sub(this.pts[0]).setY(0).normalize()
    if (!site.sea && !site.deck) this.meshes.push(new THREE.Mesh(this.disc(), apronMat))
    if (!site.air) this.meshes.push(new THREE.Mesh(this.ribbon(this.pts, true), roadMat))
    // The lane from the nearest building onto the loading ground.
    if (!site.sea && !site.deck && site.buildings.length) {
      const n = Math.ceil(edge.distanceTo(at) / 0.15)
      const lane: THREE.Vector3[] = []
      for (let i = 0; i <= n; i++) {
        const p = edge.clone().lerp(at, i / n)
        lane.push(new THREE.Vector3(p.x, site.ground(p.x, p.y), p.y))
      }
      this.meshes.push(new THREE.Mesh(this.ribbon(lane, false), roadMat))
    }
    for (const m of this.meshes) { m.receiveShadow = true; m.renderOrder = 1 }
  }

  /** The flattest clear spot just outside the buildings, on the side the road leaves by. */
  private loadingGround(edge: THREE.Vector2, dir: THREE.Vector2): THREE.Vector2 {
    const { site } = this
    const side = new THREE.Vector2(-dir.y, dir.x)
    if (site.sea) return edge.clone().addScaledVector(dir, 0.8)
    let best = edge.clone().addScaledVector(dir, 1.8 + site.core), bestCost = Infinity
    for (let r = 1.5; r <= 8; r += 0.5) for (let l = -5; l <= 5; l += 0.5) {
      const p = edge.clone().addScaledVector(dir, r).addScaledVector(side, l)
      if (p.length() < site.core + APRON_R) continue
      if (site.buildings.some(b => Math.max(Math.abs(b.x - p.x), Math.abs(b.z - p.y)) < 0.5 + APRON_R * 0.85)) continue
      let lo = Infinity, hi = -Infinity
      for (let i = 0; i < 8; i++) {
        const h = site.ground(p.x + Math.cos(i * Math.PI / 4) * APRON_R, p.y + Math.sin(i * Math.PI / 4) * APRON_R)
        lo = Math.min(lo, h); hi = Math.max(hi, h)
      }
      const cost = (hi - lo) + 0.03 * r + 0.015 * Math.abs(l)
      if (cost < bestCost) { best = p; bestCost = cost }
    }
    return best
  }

  /** The whole way out: first over the open country, then closely from the loading ground to where that line leaves the site. */
  private route(from: THREE.Vector2, to: THREE.Vector2): THREE.Vector2[] {
    const far = this.plan(from, to, Math.ceil(to.length() / COARSE) + 4, COARSE)
    const k = far.findIndex((p, i) => i > 0 && p.length() > REACH - 6)
    if (k < 0) return smoothed(far)
    // The joint is smoothed along with the rest.
    return smoothed([...this.plan(from, far[k], (REACH + 2) / FINE, FINE), ...far.slice(k + 1)])
  }

  /** Cheapest way over a grid of `off` cells each way: climbing costs, steep flanks are gone round. */
  private plan(from: THREE.Vector2, to: THREE.Vector2, off: number, size: number): THREE.Vector2[] {
    const N = off * 2 + 1
    const { site } = this
    // Heights on a grid twice as fine, looked up only where the search comes by.
    const M = N * 2 - 1
    const seen = new Float32Array(M * M).fill(NaN)
    const h = (i: number, j: number) => {
      const k = j * M + i
      if (seen[k] !== seen[k]) seen[k] = site.ground((i / 2 - off) * size, (j / 2 - off) * size)
      return seen[k]
    }
    const shut = new Uint8Array(N * N)
    const block = (x: number, z: number, r: number, round: boolean) => {
      const lo = (v: number) => Math.max(0, Math.ceil((v - r) / size + off)), hi = (v: number) => Math.min(N - 1, Math.floor((v + r) / size + off))
      for (let j = lo(z); j <= hi(z); j++) for (let i = lo(x); i <= hi(x); i++) {
        if (!round || Math.hypot((i - off) * size - x, (j - off) * size - z) < r) shut[j * N + i] = 1
      }
    }
    if (site.core) block(0, 0, site.core, true)
    for (const b of site.buildings) block(b.x, b.z, 0.9, false)
    const cell = (p: THREE.Vector2) => clampInt(p.y / size + off, N) * N + clampInt(p.x / size + off, N)
    const start = cell(from), goal = cell(to)
    const gx = goal % N, gz = Math.floor(goal / N)
    const cost = new Float32Array(N * N).fill(Infinity)
    const done = new Uint8Array(N * N)
    const prev = new Int32Array(N * N).fill(-1)
    const heap = new Heap()
    cost[start] = 0
    heap.push(start, 0)
    for (let c = heap.pop(); c >= 0 && c !== goal; c = heap.pop()) {
      if (done[c]) continue
      done[c] = 1
      const i = c % N, j = Math.floor(c / N)
      const here = h(i * 2, j * 2)
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const x = i + di, z = j + dj
        if ((!di && !dj) || x < 0 || z < 0 || x >= N || z >= N) continue
        const n = z * N + x
        if (done[n] || (shut[n] && n !== goal)) continue
        const len = Math.hypot(di, dj)
        // The steeper half of the step: a wall between two level spots is still a wall.
        const mid = h(i * 2 + di, j * 2 + dj)
        const grade = Math.max(Math.abs(mid - here), Math.abs(h(x * 2, z * 2) - mid)) * 2 / (len * size)
        // About 4° doubles the cost; past 14° only if there is no other way.
        const step = cost[c] + len * (1 + (grade / 0.07) ** 2 + (grade > 0.25 ? 40 : 0))
        if (step >= cost[n]) continue
        cost[n] = step
        prev[n] = c
        heap.push(n, step + Math.hypot(x - gx, z - gz))
      }
    }
    const way: THREE.Vector2[] = [to.clone()]
    for (let c = prev[goal]; c >= 0 && c !== start; c = prev[c]) way.push(new THREE.Vector2(c % N - off, Math.floor(c / N) - off).multiplyScalar(size))
    way.push(from.clone())
    return way.reverse()
  }

  /** Points every few metres along the planned line, closer together near the site. */
  private lay(line: THREE.Vector2[]): void {
    const { site } = this
    const add = (p: THREE.Vector3) => {
      const last = this.pts[this.pts.length - 1]
      const d = last ? last.distanceTo(p) : 0
      if (last && d < 1e-4) return
      this.cum.push(last ? this.cum[this.cum.length - 1] + d : 0)
      this.pts.push(p)
    }
    for (let i = 0; i + 1 < line.length; i++) {
      const n = Math.max(1, Math.ceil(line[i].distanceTo(line[i + 1]) / (line[i].length() < REACH ? 0.15 : 0.5)))
      for (let k = 0; k < n; k++) {
        const p = line[i].clone().lerp(line[i + 1], k / n)
        add(new THREE.Vector3(p.x, site.ground(p.x, p.y), p.y))
      }
    }
  }

  /** Turn the line on the ground into a flight path well clear of the hills. */
  private liftOff(): void {
    const g = this.pts.map(p => p.y)
    const span = 40
    const top = g.map((_, i) => Math.max(...g.slice(Math.max(0, i - span), i + span)))
    const start = this.site.sea ? 0.45 : 0
    this.pts.forEach((p, i) => {
      let s = 0, n = 0
      for (let k = Math.max(0, i - span); k < Math.min(top.length, i + span); k += 4) { s += top[k]; n++ }
      p.y = THREE.MathUtils.lerp(g[0] + start, s / n + 1.3, THREE.MathUtils.smoothstep(this.cum[i], 0.3, 9))
    })
  }

  private at(s: number, out: THREE.Vector3): void {
    const c = this.cum
    let lo = 0, hi = c.length - 1
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m }
    out.lerpVectors(this.pts[lo], this.pts[hi], THREE.MathUtils.clamp((s - c[lo]) / (c[hi] - c[lo]), 0, 1))
  }

  /** On the road `m` metres out, heading outward or back in, on the right-hand side of the road. */
  drive(m: number, outward: boolean, bay: number, pose: RoadPose): void {
    const s = m / UNIT_M
    this.at(s, pose.pos)
    this.at(Math.max(0, s - 0.15), _a)
    this.at(s + 0.15, _b)
    pose.dir.subVectors(_b, _a).setY(0).normalize()
    if (!outward) pose.dir.negate()
    if (this.site.air) { pose.up.set(0, 1, 0); return }
    // Swing out of (or in to) the turning circle of its bay on the last stretch.
    const R = BAYS[bay % BAYS.length]
    const k = THREE.MathUtils.smoothstep(s, 0, 1.6)
    const lane = R + (LANE - R) * k
    const slope = (LANE - R) * 6 * (s / 1.6) * (1 - Math.min(1, s / 1.6)) / 1.6
    _r.set(-pose.dir.z, 0, pose.dir.x)
    pose.pos.addScaledVector(_r, lane)
    pose.dir.addScaledVector(_r, outward ? slope : -slope).normalize()
    this.settle(pose)
  }

  /** Stopped at this end (`u` 0–1 through the stop): in round the circle, wait half-way, out again. */
  stop(u: number, seconds: number, bay: number, pose: RoadPose): void {
    if (this.site.air) {
      pose.pos.copy(this.pts[0])
      // Turns round on the spot once unloaded.
      const a = Math.PI * (1 - THREE.MathUtils.smoothstep(u, 0.9, 0.98))
      pose.dir.copy(this.out0).applyAxisAngle(_y, a)
      pose.up.copy(_y)
      return
    }
    const R = BAYS[bay % BAYS.length]
    const quarter = Math.min(0.45, R * UNIT_M * (Math.PI / 2) / 2.5 / seconds)
    const k = u < quarter ? 0.5 * u / quarter : u > 1 - quarter ? 1 - 0.5 * (1 - u) / quarter : 0.5
    // From the incoming side (left of the way out) round behind to the outgoing side.
    const phi = k * Math.PI
    _r.set(-this.out0.z, 0, this.out0.x)
    pose.pos.copy(this.pts[0]).addScaledVector(_r, -R * Math.cos(phi)).addScaledVector(this.out0, -R * Math.sin(phi))
    pose.dir.copy(_r).multiplyScalar(Math.sin(phi)).addScaledVector(this.out0, -Math.cos(phi)).normalize()
    this.settle(pose)
  }

  /** Wheels on the ground: height and tilt from the terrain under the truck. */
  private settle(pose: RoadPose): void {
    const { pos, dir, up } = pose
    const e = 0.12
    const { ground } = this.site
    const f = ground(pos.x + dir.x * e, pos.z + dir.z * e), b = ground(pos.x - dir.x * e, pos.z - dir.z * e)
    const r = ground(pos.x - dir.z * e, pos.z + dir.x * e), l = ground(pos.x + dir.z * e, pos.z - dir.x * e)
    pos.y = Math.max((f + b + r + l) / 4, ground(pos.x, pos.z)) + LIFT * 0.2
    _a.set(dir.x * 2 * e, f - b, dir.z * 2 * e)
    _b.set(-dir.z * 2 * e, r - l, dir.x * 2 * e)
    up.crossVectors(_b, _a).normalize()
    dir.copy(_a).normalize()
  }

  private ribbon(pts: THREE.Vector3[], fade: boolean): THREE.BufferGeometry {
    const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = []
    const t = new THREE.Vector3()
    let run = 0
    pts.forEach((p, i) => {
      t.subVectors(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]).setY(0).normalize()
      if (i) run += p.distanceTo(pts[i - 1])
      // Far out the points are further apart than the ground's creases: a little higher, or it would dip under.
      const lift = LIFT * (1 + Math.max(0, Math.hypot(p.x, p.z) - REACH) / 20)
      // Ruts fade into the loading ground at its end of the road, and into the distance at the other.
      const left = this.apron.distanceTo(p)
      const alpha = THREE.MathUtils.smoothstep(left, APRON_R * 0.45, APRON_R * 0.95) * (fade ? 1 - THREE.MathUtils.smoothstep(run * UNIT_M, ROAD_END_M * 0.6, ROAD_END_M * 0.95) : 1)
      for (let c = 0; c < 3; c++) {
        const o = (c - 1) * HALF_W
        const x = p.x - t.z * o, z = p.z + t.x * o
        pos.push(x, this.site.ground(x, z) + lift, z)
        uv.push(c / 2, run / 0.6)
        col.push(1, 1, 1, alpha)
      }
      if (i) {
        const a = (i - 1) * 3
        for (const c of [0, 1]) idx.push(a + c, a + c + 1, a + c + 3, a + c + 1, a + c + 4, a + c + 3)
      }
    })
    return finish(pos, uv, col, idx)
  }

  /** The trampled loading ground, laid over the relief. */
  private disc(): THREE.BufferGeometry {
    const { apron, site } = this
    const pos: number[] = [apron.x, apron.y + LIFT * 0.9, apron.z], uv: number[] = [0.5, 0.5], col: number[] = [1, 1, 1, 1], idx: number[] = []
    const rings = 14, segs = 48
    for (let i = 1; i <= rings; i++) for (let j = 0; j < segs; j++) {
      const a = j / segs * Math.PI * 2, r = i / rings * APRON_R * (1 + 0.07 * Math.sin(a * 3 + apron.x * 9) + 0.05 * Math.sin(a * 5 + apron.z * 7))
      const x = apron.x + Math.cos(a) * r, z = apron.z + Math.sin(a) * r
      pos.push(x, site.ground(x, z) + LIFT * 0.9, z)
      uv.push(0.5 + (x - apron.x) / 2, 0.5 + (z - apron.z) / 2)
      col.push(1, 1, 1, Math.min(1, (rings - i) / 4))
      const n = (j + 1) % segs
      const c = 1 + (i - 1) * segs + j, d = 1 + (i - 1) * segs + n
      if (i === 1) idx.push(0, d, c)
      else {
        const p = c - segs, q = d - segs
        idx.push(p, q, c, q, d, c)
      }
    }
    return finish(pos, uv, col, idx)
  }

  /** Ground the trucks have worn bare, as far as loose rocks lie. */
  worn(): { x: number; z: number; r: number }[] {
    if (this.site.sea) return []
    const out = [{ x: this.apron.x, z: this.apron.z, r: APRON_R }]
    if (!this.site.air) for (const p of this.pts) if (Math.hypot(p.x, p.z) < ROCKS) out.push({ x: p.x, z: p.z, r: HALF_W * 1.4 })
    return out
  }

  dispose(): void {
    for (const m of this.meshes) m.geometry.dispose()
  }
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _r = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0)

function finish(pos: number[], uv: number[], col: number[], idx: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** The building furthest along the way out (the site's middle if there is none). */
function outermost(list: { x: number; z: number }[], dir: THREE.Vector2): THREE.Vector2 {
  let best = new THREE.Vector2(), k = -Infinity
  for (const b of list) {
    const d = b.x * dir.x + b.z * dir.y - 0.4 * Math.abs(b.x * dir.y - b.z * dir.x)
    if (d > k) { k = d; best = new THREE.Vector2(b.x, b.z) }
  }
  return best
}

/** Take the grid's corners off a path without cutting across what it goes round; both ends stay put. */
function smoothed(way: THREE.Vector2[]): THREE.Vector2[] {
  let p = way
  for (let n = 0; n < 4; n++) {
    p = p.map((q, i) => i === 0 || i === p.length - 1 ? q : p[i - 1].clone().add(p[i + 1]).addScaledVector(q, 2).multiplyScalar(0.25))
  }
  // Chaikin, for an even curve between the points.
  for (let n = 0; n < 2; n++) {
    const q = [p[0]]
    for (let i = 0; i + 1 < p.length; i++) q.push(p[i].clone().lerp(p[i + 1], 0.25), p[i].clone().lerp(p[i + 1], 0.75))
    q.push(p[p.length - 1])
    p = q
  }
  return p
}

function clampInt(v: number, n: number): number {
  return Math.max(0, Math.min(n - 1, Math.round(v)))
}

/** Smallest-first queue for the way-finding. */
class Heap {
  private k: number[] = []
  private v: number[] = []
  push(v: number, k: number): void {
    let i = this.k.length
    this.k.push(k)
    this.v.push(v)
    while (i > 0) {
      const p = (i - 1) >> 1
      if (this.k[p] <= this.k[i]) break
      this.swap(i, p)
      i = p
    }
  }
  /** The value with the smallest key, or -1 when empty. */
  pop(): number {
    if (!this.k.length) return -1
    const top = this.v[0]
    const k = this.k.pop()!, v = this.v.pop()!
    if (this.k.length) {
      this.k[0] = k
      this.v[0] = v
      for (let i = 0; ;) {
        const l = 2 * i + 1, r = l + 1
        let m = i
        if (l < this.k.length && this.k[l] < this.k[m]) m = l
        if (r < this.k.length && this.k[r] < this.k[m]) m = r
        if (m === i) break
        this.swap(i, m)
        i = m
      }
    }
    return top
  }
  private swap(a: number, b: number): void {
    [this.k[a], this.k[b]] = [this.k[b], this.k[a]];
    [this.v[a], this.v[b]] = [this.v[b], this.v[a]]
  }
}
