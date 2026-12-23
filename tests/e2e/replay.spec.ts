import { expect, test, type Page } from '@playwright/test'

// The race replay (Task 12): the case clock drives everything on screen, the outcome banner is the strip's last
// cell, compare races both shipped playbooks, and a broken graph never animates. Live AI stays off throughout.

const node = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="${id}"]`)
const footer = (page: Page, id: string) => node(page, id).getByTestId('node-footer')
const banner = (page: Page) => page.getByTestId('outcome-banner')
const clock = (page: Page) => page.getByTestId('case-clock')

async function pickScenario(page: Page, name: RegExp) {
  await page.getByRole('combobox', { name: 'Scenario' }).click()
  await page.getByRole('option', { name }).click()
}

async function pickSpeed(page: Page, speed: '1×' | '2×' | '4×') {
  await page.getByRole('combobox', { name: 'Replay speed' }).click()
  await page.getByRole('option', { name: speed }).click()
}

async function stepTo(page: Page, at: string, maxSteps = 20) {
  for (let i = 0; i < maxSteps && (await clock(page).textContent()) !== at; i++) {
    await page.getByRole('button', { name: 'Step', exact: true }).click()
  }
  await expect(clock(page)).toHaveText(at)
}

test.beforeEach(async ({ page }) => {
  await page.route('http://127.0.0.1:8787/**', (r) => r.abort('connectionrefused'))
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(node(page, 'verdict')).toBeVisible()
  await expect(page.getByRole('switch', { name: 'Live AI' })).toHaveAttribute('aria-checked', 'false')
})

test('improved playbook, historical scenario: Replay runs to a STOPPED banner', async ({ page }) => {
  await pickScenario(page, /Historical/)
  await pickSpeed(page, '4×')
  await page.getByTestId('replay-primary').click()
  await expect(page.getByTestId('state-chip')).toHaveText('Running')
  await expect(banner(page)).toBeVisible({ timeout: 20_000 })
  expect(await banner(page).innerText()).toContain('STOPPED')
  await expect(page.getByTestId('state-chip')).toHaveText('Complete')
  await expect(clock(page)).toHaveText('T+107')
})

test('assume breach: STOPPED, and the timeline shows the attacker login prevented', async ({ page }) => {
  await pickScenario(page, /Assume breach/)
  await pickSpeed(page, '4×')
  await page.getByTestId('replay-primary').click()
  await expect(banner(page)).toBeVisible({ timeout: 20_000 })
  expect(await banner(page).innerText()).toContain('STOPPED')
  const login = page.getByTestId('timeline-row').filter({ hasText: 'Attacker logs in' })
  await expect(login).toHaveCount(1)
  await expect(login).toContainText('prevented')
  expect(await login.innerText()).toContain('CAUGHT')
  // The strip's cell reads as prevented, never as a green "Attacker logs in".
  await expect(page.locator('[data-step="attackerLogin"]')).toHaveAttribute('data-look', 'caught')
  await expect(page.locator('[data-step="attackerLogin"]')).toContainText('Login blocked')
})

test('compare: the 2016 actual workflow is a BREACH, and Open on canvas is undoable', async ({ page }) => {
  await page.getByRole('button', { name: 'Compare' }).click()
  const actual = page.getByTestId('compare-entry').filter({ hasText: '2016 actual workflow' })
  await expect(actual).toBeVisible()
  expect(await actual.getByTestId('compare-outcome').innerText()).toContain('BREACH')
  const improved = page.getByTestId('compare-entry').filter({ hasText: 'Improved' })
  expect(await improved.getByTestId('compare-outcome').innerText()).toContain('STOPPED')
  // The 2016 workflow has no AI triage step, so it never shows an AI score; the improved one shows the score it used.
  await expect(actual.getByTestId('compare-ai')).toHaveText('Not in this playbook')
  await expect(improved.getByTestId('compare-ai')).toHaveAttribute('data-ai-use', 'ran')
  await expect(improved.getByTestId('compare-ai')).toContainText(/\d\.\d\d/)

  await actual.getByRole('button', { name: /Open .* on canvas/ }).click()
  await expect(page.locator('.react-flow__node')).toHaveCount(3)
  await page.keyboard.press('Control+z')
  await expect(page.locator('.react-flow__node')).toHaveCount(9)
})

test('a cycle stops the replay with a toast that names it, and no banner', async ({ page }) => {
  // Connect the last step (Lessons learned) back to the first (Report button).
  const from = node(page, 'lessons').locator('.react-flow__handle[data-handleid="s"]')
  const to = node(page, 'intake').locator('.react-flow__handle[data-handleid="t"]')
  await node(page, 'lessons').hover()
  const a = (await from.boundingBox())!
  const b = (await to.boundingBox())!
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
  await page.mouse.down()
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 })
  await page.mouse.up()
  await expect(page.locator('.react-flow__edge[data-id="e-lessons-intake"]')).toHaveCount(1)

  await page.getByTestId('replay-primary').click()
  const toastEl = page.locator('[data-sonner-toast]').filter({ hasText: /cycle/i })
  await expect(toastEl).toBeVisible()
  // Steps are named by label, never by id.
  await expect(toastEl).toContainText('Lessons learned')
  await expect(toastEl).not.toContainText('lessons ->')
  // The cycle's steps are highlighted on the canvas.
  await expect(node(page, 'intake').locator('[data-flagged]')).toHaveCount(1)
  await expect(node(page, 'lessons').locator('[data-flagged]')).toHaveCount(1)
  // M8: not by colour alone; the footer says "Graph issue" with an icon.
  await expect(footer(page, 'lessons')).toHaveText(/graph issue/i)
  await page.waitForTimeout(1500)
  await expect(banner(page)).toHaveCount(0)
  await expect(page.getByTestId('state-chip')).toHaveText('Ready')
  await expect(clock(page)).toHaveText('T+000')
})

test('reveal rule: at T+102 and T+107 Containment is applied but its outcome is pending until T+120', async ({ page }) => {
  await pickScenario(page, /Assume breach/)
  await stepTo(page, 'T+102')
  await expect(page.getByTestId('state-chip')).toHaveText('Paused')
  await expect(footer(page, 'contain')).toHaveText('Applied · outcome pending')
  const containRows = page.getByTestId('timeline-row').and(page.locator('[data-node="contain"]'))
  await expect(containRows).toHaveCount(1)
  expect(await containRows.innerText()).toContain('PENDING')
  expect(await containRows.innerText()).not.toContain('CAUGHT')
  await expect(page.locator('[data-step="attackerLogin"]')).toHaveAttribute('data-look', 'scheduled')
  await expect(page.getByTestId('next-attack')).toContainText('in 18 min')

  await stepTo(page, 'T+107')
  await expect(footer(page, 'contain')).toHaveText('Applied · outcome pending')
  await expect(containRows).toHaveCount(1)
  expect(await containRows.innerText()).not.toContain('CAUGHT')
  await expect(banner(page)).toHaveCount(0)

  // The deciding moment: the login attempt at T+120.
  await stepTo(page, 'T+120')
  await expect(footer(page, 'contain')).toContainText('Caught')
  await expect(containRows).toHaveCount(2)
  expect(await containRows.last().innerText()).toContain('CAUGHT')
  await expect(banner(page)).toBeVisible()
})

test('moving a node during a replay keeps the results (R24)', async ({ page }) => {
  await pickScenario(page, /Assume breach/)
  await stepTo(page, 'T+060')
  await expect(footer(page, 'headers')).toContainText('Caught')
  const box = (await node(page, 'lessons').boundingBox())!
  await page.mouse.move(box.x + 100, box.y + 70)
  await page.mouse.down()
  await page.mouse.move(box.x + 100, box.y + 120, { steps: 6 })
  await page.mouse.up()
  await expect(clock(page)).toHaveText('T+060')
  await expect(footer(page, 'headers')).toContainText('Caught')
  await expect(page.getByTestId('state-chip')).toHaveText('Paused')
})

const BANNERS = [
  { min: 15, end: 'T+120', lines: ['STOPPED', 'Login attempt blocked T+120', 'Credentials reset + MFA enforced T+102'] },
  { min: 34, end: 'T+140', lines: ['CONTAINED', 'Attacker logged in T+120', 'Mailbox collection blocked T+140'] },
]
for (const width of [1280, 1440, 1600]) for (const { min, end, lines } of BANNERS) {
  test(`the outcome banner shows its whole reason with ${min}-minute containment at ${width} wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await pickScenario(page, /Assume breach/)
    await node(page, 'contain').click()
    const duration = page.getByTestId('duration-input')
    await duration.fill(String(min))
    await duration.press('Tab')
    await stepTo(page, end)
    const shown = await banner(page).innerText()
    for (const line of lines) expect(shown).toContain(line)
    // The right edge of the longest text must stay inside the banner, with some padding left.
    const room = await banner(page).evaluate((el) => {
      const right = (n: Node) => { const r = document.createRange(); r.selectNodeContents(n); return r.getBoundingClientRect().right }
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      let text = 0
      while (walk.nextNode()) text = Math.max(text, right(walk.currentNode))
      return el.getBoundingClientRect().right - text
    })
    expect(room).toBeGreaterThanOrEqual(8)
  })
}
