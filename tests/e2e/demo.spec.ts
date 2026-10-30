import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'

// The scripted interview demo (Task 14), at 1440×900 with Live AI off.
//   Beat 1: Compare → open the 2016 actual workflow → replay the historical scenario at 1× in real time → BREACH.
//   Beat 2: Compare → open the improved playbook → historical → STOPPED; then assume breach, where Containment's
//           controls (live T+102) stop the attacker's login at T+120 → STOPPED.
// Beat 1 runs at real 1× timing end to end; everything after it uses Step, so the spec stays fast.
// It saves the demo screenshots to screenshots/ (gitignored) for the owner's review. The bridge is never started:
// its health check is refused, so the pill reads "Bridge offline · cached" and no claude process runs.
//
// The second part measures the top bar at 1280, 1440 and 1600 wide (DESIGN.md: nothing overlaps or truncates),
// offline, while asking Claude Code (Cancel replaces Step), and with Live AI degraded.

const BRIDGE = 'http://127.0.0.1:8787'
const SHOTS = path.join(process.cwd(), 'screenshots')

const node = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="${id}"]`)
const footer = (page: Page, id: string) => node(page, id).getByTestId('node-footer')
const banner = (page: Page) => page.getByTestId('outcome-banner')
const clock = (page: Page) => page.getByTestId('case-clock')
const chip = (page: Page) => page.getByTestId('state-chip')
const inspector = (page: Page) => page.getByRole('complementary', { name: 'Inspector' })
const stepButton = (page: Page) => page.getByRole('button', { name: 'Step', exact: true })
const minutes = (t: string | null) => Number((t ?? '').replace('T+', ''))

async function pickScenario(page: Page, name: RegExp) {
  await page.getByRole('combobox', { name: 'Scenario' }).click()
  await page.getByRole('option', { name }).click()
}

/** Step event by event until the clock reads `at` (Step pauses at each engine event). */
async function stepTo(page: Page, at: string, maxSteps = 25) {
  for (let i = 0; i < maxSteps && (await clock(page).textContent()) !== at; i++) {
    if (minutes(await clock(page).textContent()) > minutes(at)) break
    await stepButton(page).click()
  }
  await expect(clock(page)).toHaveText(at)
}

/** Step until the replay completes. */
async function stepToEnd(page: Page, maxSteps = 25) {
  for (let i = 0; i < maxSteps && (await chip(page).textContent()) !== 'Complete'; i++) await stepButton(page).click()
  await expect(chip(page)).toHaveText('Complete')
}

/** Open a shipped playbook from the Compare panel, then close the panel so the inspector returns. */
async function openFromCompare(page: Page, name: RegExp, shot?: string) {
  await page.getByRole('button', { name: 'Compare' }).click()
  const panel = page.getByTestId('compare-panel')
  await expect(panel.getByTestId('compare-entry')).toHaveCount(2)
  if (shot) {
    await expect(panel.getByTestId('compare-outcome').first()).toBeVisible()
    await page.screenshot({ path: path.join(SHOTS, shot) })
  }
  await panel.getByRole('button', { name }).click()
  await page.getByRole('button', { name: 'Close compare' }).click()
  await expect(inspector(page)).toBeVisible()
}

/** Screenshots are demo frames: wait for toasts to leave and the pointer to rest off the canvas. */
async function shoot(page: Page, file: string) {
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 10_000 })
  await page.mouse.move(720, 20)
  await page.waitForTimeout(700) // node resolve (600 ms) and token motion settle
  await page.screenshot({ path: path.join(SHOTS, file) })
}

test.describe('scripted interview demo', () => {
  test.setTimeout(150_000)

  test.beforeEach(async ({ page }) => {
    await page.route(`${BRIDGE}/**`, (r) => r.abort('connectionrefused'))
    await page.goto('/')
    await page.evaluate(() => localStorage.clear())
    await page.reload()
    await expect(node(page, 'verdict')).toBeVisible()
    await expect(page.getByRole('switch', { name: 'Live AI' })).toHaveAttribute('aria-checked', 'false')
    await expect(page.getByTestId('ai-pill')).toContainText('Bridge offline · cached')
    await page.evaluate(() => document.fonts.ready)
  })

  test('Beat 1 (2016 actual: BREACH) then Beat 2 (improved: STOPPED, historical and assume breach)', async ({ page }) => {
    /* ---------- Beat 1: the 2016 workflow, historical, at 1× in real time ---------- */
    await pickScenario(page, /Historical/)
    await openFromCompare(page, /Open 2016 actual workflow on canvas/, 'demo-compare.png')
    await expect(page.locator('.react-flow__node')).toHaveCount(3)
    await expect(page.getByRole('combobox', { name: 'Replay speed' })).toContainText('1×')

    const started = Date.now()
    await page.getByTestId('replay-primary').click()
    await expect(chip(page)).toHaveText('Running')
    await expect(banner(page)).toBeVisible({ timeout: 40_000 })
    const realSeconds = (Date.now() - started) / 1000
    // At 1× the 2016 historical replay takes about 20.5 s (R27 fast-forward keeps every demo ≤ 35 s).
    expect(realSeconds).toBeGreaterThan(12)
    expect(realSeconds).toBeLessThan(35)
    test.info().annotations.push({ type: 'beat1-real-seconds', description: realSeconds.toFixed(1) })
    expect(await banner(page).innerText()).toContain('BREACH')
    await expect(chip(page)).toHaveText('Complete')
    await expect(clock(page)).toHaveText('T+195')
    await expect(footer(page, 'verdict')).toContainText(/MISSED/i)
    await expect(page.locator('[data-step="mailboxCollection"]')).toHaveAttribute('data-look', 'missed')
    await shoot(page, 'demo-beat1-end.png')

    // The pause the owner explains: the Human verdict has just closed the case as benign at T+060.
    await page.getByRole('button', { name: 'Reset' }).click()
    await expect(chip(page)).toHaveText('Ready')
    await stepTo(page, 'T+060')
    await node(page, 'verdict').click()
    await expect(inspector(page).getByLabel('Step label')).toHaveValue('Human verdict')
    await expect(footer(page, 'verdict')).toContainText(/MISSED/i)
    await expect(inspector(page)).toContainText('None. No analysis step produced evidence before the verdict.')
    await shoot(page, 'demo-beat1.png')

    /* ---------- Beat 2: the improved playbook, historical, by Step ---------- */
    await openFromCompare(page, /Open Improved credential-phish playbook on canvas/)
    await expect(page.locator('.react-flow__node')).toHaveCount(9)
    await stepToEnd(page)
    expect(await banner(page).innerText()).toContain('STOPPED')
    await expect(clock(page)).toHaveText('T+107')
    await expect(page.locator('[data-step="click"]')).toHaveAttribute('data-look', 'caught')
    await expect(page.locator('[data-step="click"]')).toContainText('Click prevented')
    await shoot(page, 'demo-beat2.png')

    /* ---------- Beat 2, assume breach: Containment races the login ---------- */
    await pickScenario(page, /Assume breach/)
    await expect(chip(page)).toHaveText('Ready')
    await stepTo(page, 'T+102')
    await node(page, 'contain').click()
    await expect(inspector(page).getByLabel('Step label')).toHaveValue('Containment')
    // Resume at 1× and pause on T+105 (the notification is running, so the clock moves at the normal rate).
    await page.getByTestId('replay-primary').click()
    await page.waitForFunction(() => {
      const t = document.querySelector('[data-testid="case-clock"]')?.textContent ?? ''
      return Number(t.replace('T+', '')) >= 105
    }, undefined, { polling: 'raf' })
    await page.getByTestId('replay-primary').click()
    await expect(chip(page)).toHaveText('Paused')
    const pausedAt = minutes(await clock(page).textContent())
    expect(pausedAt).toBeGreaterThanOrEqual(105)
    expect(pausedAt).toBeLessThan(110)
    // Pending: the controls are live, the login they race is still ahead. No result, no green.
    await expect(footer(page, 'contain')).toContainText(/Applied · outcome pending/i)
    await expect(inspector(page)).toContainText('Controls applied · outcome pending')
    await expect(inspector(page)).toContainText('Control lead time: 18 min')
    await expect(inspector(page)).toContainText('The outcome is decided at T+120, when the login attempt is made.')
    await expect(inspector(page).getByTestId('result-status')).toHaveCount(0)
    await shoot(page, 'demo-beat2-assume-breach.png')

    // The same frame at 1280 wide: the canvas gives way, the rails and the node text do not.
    // The top bar falls back to two compact rows; Fit view returns to the home view for the new canvas size.
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.getByRole('button', { name: 'Fit view' }).click()
    await page.waitForTimeout(400) // the Fit view pan (200 ms)
    await expect(footer(page, 'contain')).toContainText(/Applied · outcome pending/i)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280)
    // Nothing on the canvas sits under the zoom controls.
    const controls = (await page.locator('.react-flow__controls').boundingBox())!
    for (const box of await Promise.all((await page.locator('.react-flow__node').all()).map((n) => n.boundingBox()))) {
      const b = box!
      const hit = b.x < controls.x + controls.width && controls.x < b.x + b.width && b.y < controls.y + controls.height && controls.y < b.y + b.height
      expect(hit).toBe(false)
    }
    await shoot(page, 'demo-1280.png')
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.getByRole('button', { name: 'Fit view' }).click()

    // T+120: the login attempt meets reset credentials and MFA. Caught, STOPPED.
    await stepToEnd(page)
    await expect(clock(page)).toHaveText('T+120')
    expect(await banner(page).innerText()).toContain('STOPPED')
    await expect(banner(page)).toContainText('Login attempt blocked')
    await expect(footer(page, 'contain')).toContainText(/CAUGHT/i)
    await expect(page.locator('[data-step="attackerLogin"]')).toHaveAttribute('data-look', 'caught')
    await expect(page.locator('[data-step="attackerLogin"]')).toContainText('Login blocked')
    await expect(inspector(page)).toContainText('Caught at T+120')
    await shoot(page, 'demo-beat2-assume-breach-end.png')
  })
})

/* ================= top bar: nothing overlaps or truncates ================= */

type TopBarMeasure = { overlaps: string[][]; truncated: string[]; scrollWidth: number; pill: string; cols: number[][]; rows: number }

async function measureTopBar(page: Page): Promise<TopBarMeasure> {
  return page.evaluate(() => {
    const header = document.querySelector('[data-testid="top-bar"]')!
    const cols = [...header.children].map((c) => { const r = c.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)] })
    const kids = [...header.querySelectorAll(':scope > div > *')]
      .filter((e) => e.getBoundingClientRect().width > 0 && getComputedStyle(e).display !== 'none')
      .map((e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, name: (e.textContent || e.getAttribute('aria-label') || e.tagName).trim().slice(0, 28) } })
    const overlaps: string[][] = []
    for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++)
      if (kids[i].l < kids[j].r - 0.5 && kids[j].l < kids[i].r - 0.5 && kids[i].t < kids[j].b - 0.5 && kids[j].t < kids[i].b - 0.5) overlaps.push([kids[i].name, kids[j].name])
    // Any text-bearing element clipped by its own box (ellipsis or hidden overflow).
    const truncated = [...header.querySelectorAll<HTMLElement>('*')]
      .filter((e) => e.childElementCount === 0 && (e.textContent ?? '').trim() !== '' && e.getBoundingClientRect().width > 0)
      .filter((e) => e.scrollWidth > e.clientWidth + 0.5 || (e instanceof HTMLInputElement && e.scrollWidth > e.clientWidth + 0.5))
      .map((e) => (e.textContent ?? '').trim())
    const name = header.querySelector<HTMLInputElement>('[data-measure="playbook-name"]')
    if (name && name.scrollWidth > name.clientWidth + 0.5) truncated.push(`name: ${name.value}`)
    const pill = header.querySelector('[data-measure="ai-pill"]')?.textContent ?? ''
    const rows = Math.round(header.getBoundingClientRect().height)
    return { overlaps, truncated, scrollWidth: document.documentElement.scrollWidth, pill, cols, rows }
  })
}

test.describe('top bar at 1280, 1440 and 1600 wide', () => {
  for (const width of [1280, 1440, 1600]) {
    test(`${width}: offline, asking Claude Code (Cancel), and Live AI degraded`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      let hang = true
      await page.route(`${BRIDGE}/health`, (r) => r.fulfill({ json: { claude: true, version: '2.1.0' }, headers: { 'Access-Control-Allow-Origin': '*' } }))
      // First a request that hangs (Asking…), then one that fails (degraded).
      await page.route(`${BRIDGE}/triage`, (r) => (hang ? undefined : r.abort('failed')))
      await page.goto('/')
      await page.evaluate(() => localStorage.clear())
      await page.reload()
      await expect(node(page, 'verdict')).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      await expect(page.getByTestId('ai-pill')).toContainText('Claude Code connected')

      const check = async (state: string) => {
        await page.mouse.move(width / 2, 600)
        const m = await measureTopBar(page)
        test.info().annotations.push({ type: `topbar-${width}-${state}`, description: JSON.stringify(m) })
        expect(m.overlaps, `${width} ${state} overlaps`).toEqual([])
        expect(m.truncated, `${width} ${state} truncated`).toEqual([])
        expect(m.scrollWidth, `${width} ${state} page scroll`).toBeLessThanOrEqual(width)
        return m
      }

      await check('connected')

      // Asking: the triage request hangs; Replay reads "Asking…", Cancel takes Step's place, chip "Asking AI…".
      await page.getByRole('switch', { name: 'Live AI' }).click()
      await page.getByTestId('replay-primary').click()
      await expect(chip(page)).toHaveText('Asking AI…')
      await expect(page.getByTestId('cancel-ai')).toBeVisible()
      await check('asking')
      await page.getByTestId('cancel-ai').click()
      await expect(page.getByTestId('cancel-ai')).toHaveCount(0)

      // Degraded: a live request fails, the pill says so.
      hang = false
      await page.getByRole('button', { name: 'Reset' }).click()
      await page.getByTestId('replay-primary').click()
      await expect(page.getByTestId('ai-pill')).toContainText('Live AI degraded · cached')
      const degraded = await check('degraded')
      expect(degraded.pill).toBe('Live AI degraded · cached')

      // Offline: the bridge is not running at load.
      await page.unroute(`${BRIDGE}/health`)
      await page.route(`${BRIDGE}/health`, (r) => r.abort('connectionrefused'))
      await page.reload()
      await expect(page.getByTestId('ai-pill')).toContainText('Bridge offline · cached')
      await check('offline')
    })
  }
})
