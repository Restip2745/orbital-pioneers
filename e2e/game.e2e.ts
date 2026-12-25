import { expect, test, type Page } from '@playwright/test'

/**
 * The first ten minutes, through the real UI: title screen → new game → captain's
 * briefing → probe a region → found an outpost → save to a slot → reload → load it back.
 * Time is fast-forwarded through the game's debug handle (window.__op) instead of waiting.
 */

type Op = {
  game: {
    sol: number
    state: { bases: unknown[]; missions: unknown[]; ship: { probes: number; outpostKits: number }; seed: string }
    tile(c: number, r: number): { polarCap: boolean; slopeDeg: number; bearing: number; ice: number; metal: number }
    advance(s: number): void
    stopOnDecisions: boolean
  }
  view: { onPick(t: { col: number; row: number } | null, kind: 'click' | 'dbl'): void }
  hud: { render(force?: boolean): void; closeDialog(): boolean; dialogOpen: boolean }
}

const errors: string[] = []

async function opReady(page: Page) {
  await page.waitForFunction(() => !!(window as unknown as { __op?: unknown }).__op && !document.querySelector('.loading'), null, { timeout: 90_000 })
}

/** Run the clock and skip the events and requests it raises (those are covered by unit tests). */
async function fastForward(page: Page, seconds: number, until?: string) {
  await page.evaluate(([sec, cond]) => {
    const op = (window as unknown as { __op: Op }).__op
    const g = op.game
    g.stopOnDecisions = false
    const done = cond ? new Function('g', `return ${cond}`) as (g: Op['game']) => boolean : () => false
    for (let t = 0; t < sec && !done(g); t += 600) g.advance(600)
    g.stopOnDecisions = true
    // Drop what came up meanwhile, so no dialog opens over the next click.
    const st = g.state as unknown as { events?: unknown[]; requests?: unknown[]; featureNews?: unknown }
    st.events = []
    st.requests = []
    st.featureNews = undefined
    ;(g as unknown as { interrupted: boolean }).interrupted = false
    for (let i = 0; i < 5 && op.hud.dialogOpen; i++) {
      // An event dialog only closes once answered: take its first open option.
      document.querySelector<HTMLButtonElement>('[data-action="evopt"]:not([disabled])')?.click()
      document.querySelector<HTMLButtonElement>('[data-action="evdone"]')?.click()
      op.hud.closeDialog()
    }
    op.hud.render(true)
  }, [seconds, until ?? ''] as const)
}

test.beforeEach(async ({ page }) => {
  errors.length = 0
  page.on('pageerror', e => errors.push(e.message))
})

test('new game, probe, outpost, save and load', async ({ page }) => {
  // Drawing on CI's software GPU takes about a second a frame at desktop size: 3 to 5 minutes for the whole walk-through.
  test.setTimeout(480_000)
  await page.goto('/')
  // Splash: any click opens the menu.
  await page.locator('.title-screen').click()
  await page.locator('[data-menu="new"]').click()
  await page.locator('[data-pl="quick"]').click()
  // A fixed world: with a random seed this walk-through fails now and then.
  await page.locator('#seed').fill('E2E')
  await page.locator('#start').click()
  await opReady(page)

  // The captain's briefing: three pages, then into the game.
  for (let i = 0; i < 3; i++) await page.locator('[data-bf="next"]').click()
  await expect(page.locator('[data-bf="next"]')).toHaveCount(0)

  // Pick a flat, firm, icy region the way a player would read the map.
  const site = await page.evaluate(() => {
    const g = (window as unknown as { __op: Op }).__op.game
    let best = { col: 0, row: 0, score: -1 }
    for (let row = 8; row < 24; row++) for (let col = 0; col < 64; col++) {
      const t = g.tile(col, row)
      if (t.polarCap || t.slopeDeg > 8 || t.bearing < 0.4) continue
      const s = t.ice + t.metal * 0.5
      if (s > best.score) best = { col, row, score: s }
    }
    return best
  })
  const select = () => page.evaluate(s => {
    // The same path as tapping the region on the globe (opens the region drawer on a phone).
    ;(window as unknown as { __op: Op }).__op.view.onPick(s, 'click')
  }, site)
  await select()

  // Probe it.
  const probes = await page.evaluate(() => (window as unknown as { __op: Op }).__op.game.state.ship.probes)
  await page.locator('[data-action="dlg"][data-arg="probe"]:visible').first().click()
  await page.locator('[data-action="probe"]:visible').click()
  await expect.poll(() => page.evaluate(() => (window as unknown as { __op: Op }).__op.game.state.ship.probes)).toBe(probes - 1)
  // The clicks and the launch made sounds (audio unlocks on the first real click).
  expect(await page.evaluate(() => (window as unknown as { __op: { sfx: { plays: number } } }).__op.sfx.plays)).toBeGreaterThan(2)
  await fastForward(page, 3 * 86400, 'g.state.missions.length === 0')

  // Found an outpost there. Landing accidents (1 % a landing) and storm holds are part of the game, not of this test.
  await page.evaluate(() => {
    const g = (window as unknown as { __op: Op }).__op.game as unknown as { landingRisk(): number; state: { storms: unknown[]; nextStormT: number } }
    g.landingRisk = () => 0
    g.state.storms = []
    g.state.nextStormT = -1
  })
  await select()
  await page.locator('[data-action="dlg"][data-arg="outpost"]:visible').first().click()
  await page.locator('[data-action="outpost"]:visible').click()
  await fastForward(page, 5 * 86400, 'g.state.bases.length > 0')
  const bases = await page.evaluate(() => (window as unknown as { __op: Op }).__op.game.state.bases.length)
  expect(bases).toBe(1)
  // The frame loop feeds the ambient mix: from the planet view the ark's hum is in it.
  // (Mix rules per place are unit-tested; a close-up of the outpost is too slow to draw on CI's software GPU.)
  await expect.poll(() => page.evaluate(() => (window as unknown as { __op: { ambience: { levels: { ark: number } } } }).__op.ambience.levels.ark), { timeout: 30_000 }).toBeGreaterThan(0)
  const sol = await page.evaluate(() => Math.floor((window as unknown as { __op: Op }).__op.game.sol))

  // Save to slot 2 from the pause menu.
  await page.evaluate(() => (window as unknown as { __op: { ctl: { openMenu(): void } } }).__op.ctl.openMenu())
  await page.locator('[data-menu="save"]').click()
  await page.locator('[data-menu="saveto:slot2"]').click()
  await expect(page.locator('.save-row', { hasText: '存檔 2' })).toContainText(`Sol ${sol}`)

  // Reload: Continue is offered; load slot 2 from the list instead.
  await page.reload()
  await page.locator('.title-screen').click()
  await expect(page.locator('[data-menu="continue"]')).toBeVisible()
  await page.locator('[data-menu="load"]').click()
  await page.locator('[data-menu="loadfrom:slot2"]').click()
  await opReady(page)
  const loaded = await page.evaluate(() => {
    const g = (window as unknown as { __op: Op }).__op.game
    return { bases: g.state.bases.length, sol: Math.floor(g.sol) }
  })
  expect(loaded).toEqual({ bases: 1, sol })
  // Time runs again after loading (once any decision the outpost brought up is out of the way).
  // The outpost's next proposal is due minutes after this save, and opening its 3D scene can hold up
  // CI's software GPU past the limit below: that is drawing time, not the clock, so the proposal waits.
  await page.evaluate(() => {
    const g = (window as unknown as { __op: Op }).__op.game
    for (const b of g.state.bases as { nextAutoT?: number }[]) b.nextAutoT = Infinity
  })
  const t0 = await page.evaluate(() => (window as unknown as { __op: Op }).__op.game.sol)
  await fastForward(page, 0)
  await expect.poll(() => page.evaluate(() => (window as unknown as { __op: Op }).__op.game.sol), { timeout: 60_000 }).toBeGreaterThan(t0)

  expect(errors).toEqual([])
})

test('a broken save falls back to the autosave', async ({ page }) => {
  await page.goto('/')
  await page.locator('.title-screen').click()
  await page.locator('[data-menu="new"]').click()
  await page.locator('[data-pl="quick"]').click()
  await page.locator('#start').click()
  await opReady(page)
  await page.locator('[data-bf="skip"]').click()
  await fastForward(page, 2 * 86400)
  await page.evaluate(() => (window as unknown as { __op: { ctl: { save(): void } } }).__op.ctl.save())
  // Leaving the page writes an autosave.
  await page.reload()
  await page.evaluate(() => localStorage.setItem('orbital-dawn-save:slot1', '{"broken'))
  await page.reload()
  await page.locator('.title-screen').click()
  await page.locator('[data-menu="load"]').click()
  await page.locator('[data-menu="loadfrom:slot1"]').click()
  await opReady(page)
  await expect(page.locator('.toast', { hasText: '已損毀' })).toBeVisible()
  expect(errors).toEqual([])
})

test('the interface look is picked in settings and remembered', async ({ page }) => {
  await page.goto('/')
  const look = () => page.evaluate(() => document.documentElement.dataset.theme)
  expect(await look()).toBe('dawn')
  await page.locator('.title-screen').click()
  await page.locator('[data-menu="settings"]').click()
  await page.locator('#ts-theme').selectOption('star')
  expect(await look()).toBe('star')
  await page.reload()
  expect(await look()).toBe('star')
  expect(errors).toEqual([])
})

test('the open layer list stays clear of the event log and the cards above it', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'desktop layout')
  await page.goto('/')
  await page.locator('.title-screen').click()
  await page.locator('[data-menu="new"]').click()
  await page.locator('[data-pl="quick"]').click()
  // A fixed world with the clock stopped: a storm sighted early on would open its dialog over the buttons.
  await page.locator('#seed').fill('E2E')
  await page.locator('#start').click()
  await opReady(page)
  await page.locator('[data-bf="skip"]').click()
  await page.evaluate(() => (window as unknown as { __op: { ctl: { setSpeed(i: number): void } } }).__op.ctl.setSpeed(0))
  await page.locator('[data-action="layers"]').click()
  for (const [width, height] of [[1920, 950], [1366, 650]]) {
    await page.setViewportSize({ width, height })
    for (const logOpen of [false, true]) {
      const hits = await page.evaluate(open => {
        const log = document.querySelector('#log')!
        if (log.classList.contains('collapsed') === open) document.querySelector<HTMLElement>('#log [data-action="logtoggle"]')!.click()
        const a = document.querySelector('#mapnav .more')!.getBoundingClientRect()
        return ['#log', '#tutorial', '#goal', '.nextact'].filter(sel => {
          const b = document.querySelector(sel)?.getBoundingClientRect()
          return !!b && b.width > 0 && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
        })
      }, logOpen)
      expect(hits, `${width}x${height}, log ${logOpen ? 'open' : 'closed'}`).toEqual([])
    }
  }
  expect(errors).toEqual([])
})

test('the opening story leads into the game', async ({ page }, info) => {
  test.setTimeout(480_000)
  // Full desktop size takes a software GPU over four minutes; the layout is the same from 821 px up.
  if (info.project.name === 'desktop') await page.setViewportSize({ width: 960, height: 540 })
  await page.goto('/')
  // The story draws three scenes of its own: the light setting keeps this within reach of a software GPU.
  await page.evaluate(() => localStorage.setItem('orbital-dawn-quality', 'low'))
  await page.reload()
  await page.locator('.title-screen').click()
  await page.locator('[data-menu="new"]').click()
  await page.locator('[data-pl="skip"]').click({ timeout: 90_000 })
  await page.locator('[data-planet="super-earth"]').click({ timeout: 90_000 })
  await page.locator('[data-pl="toDock"]').click()
  await page.locator('[data-kit="seed"]').click({ timeout: 90_000 })
  await page.locator('[data-pl="depart"]').click()
  await page.locator('[data-pl="skip"]').click({ timeout: 90_000 })
  await page.locator('[data-inc]').fill('38', { timeout: 120_000 })
  await page.locator('[data-tut]').uncheck()
  await page.locator('[data-pl="burn"]').click()
  // The HUD stays away until the camera has pulled out to the view the game starts in.
  await expect(page.locator('body')).toHaveClass(/cine-on/, { timeout: 180_000 })
  await expect(page.locator('body')).not.toHaveClass(/cine-on/, { timeout: 180_000 })
  await expect(page.locator('.briefing-bg')).toBeVisible({ timeout: 60_000 })
  const st = await page.evaluate(() => {
    const op = (window as unknown as { __op: { game: { state: { planetId: string; missionId: string; t: number; orbit: { inc: number }; tutorial: { enabled: boolean } } }; view: { camera: { position: { x: number; y: number; z: number } } } } }).__op
    const s = op.game.state, c = op.view.camera.position
    return { planet: s.planetId, mission: s.missionId, t: s.t, inc: Math.round((s.orbit.inc * 180) / Math.PI), tut: s.tutorial.enabled, cam: [c.x, c.y, c.z].map(v => Math.round(v * 100) / 100) }
  })
  expect(st).toEqual({ planet: 'super-earth', mission: 'seed', t: 0, inc: 38, tut: false, cam: [0.6, 1.4, 3.6] })
  expect(errors).toEqual([])
})
