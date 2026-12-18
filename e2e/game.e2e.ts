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
    const st = g.state as unknown as { events?: unknown[]; requests?: unknown[] }
    st.events = []
    st.requests = []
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
  await page.goto('/')
  // Splash: any click opens the menu.
  await page.locator('.title-screen').click()
  await page.locator('[data-menu="new"]').click()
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

  // Found an outpost there.
  await select()
  await page.locator('[data-action="dlg"][data-arg="outpost"]:visible').first().click()
  await page.locator('[data-action="outpost"]:visible').click()
  await fastForward(page, 5 * 86400, 'g.state.bases.length > 0')
  const bases = await page.evaluate(() => (window as unknown as { __op: Op }).__op.game.state.bases.length)
  expect(bases).toBe(1)
  // Looking at the outpost from close up: its machinery is in the ambient mix.
  await page.evaluate(() => {
    const op = (window as unknown as { __op: { hud: { focusUnit(k: string): void }; game: { state: { bases: { id: number }[] } } } }).__op
    op.hud.focusUnit(`b:${op.game.state.bases[0].id}`)
  })
  // If this fails, the message says where the camera was.
  let last: unknown = null
  await expect.poll(async () => {
    last = await page.evaluate(() => {
      const op = (window as unknown as { __op: { ambience: { levels: Record<string, number> }; view: { currentFocus: unknown; cameraAltKm: number; quality: string } } }).__op
      return { levels: op.ambience.levels, focus: op.view.currentFocus, km: Math.round(op.view.cameraAltKm * 10) / 10, quality: op.view.quality, modal: !!document.querySelector('.title-screen, .modal-bg') }
    })
    return (last as { levels: { base: number } }).levels.base > 0
  }, { timeout: 30_000, message: 'outpost machinery in the ambient mix' }).toBe(true).catch(e => { throw new Error(`${(e as Error).message}\nlast: ${JSON.stringify(last)}`) })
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
  const t0 = await page.evaluate(() => (window as unknown as { __op: Op }).__op.game.sol)
  await fastForward(page, 0)
  await expect.poll(() => page.evaluate(() => (window as unknown as { __op: Op }).__op.game.sol), { timeout: 30_000 }).toBeGreaterThan(t0)

  expect(errors).toEqual([])
})

test('a broken save falls back to the autosave', async ({ page }) => {
  await page.goto('/')
  await page.locator('.title-screen').click()
  await page.locator('[data-menu="new"]').click()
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
