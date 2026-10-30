import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, test, type Page, type Route } from '@playwright/test'
import { parsePlaybook } from '../../src/domain/playbookIO'

// Task 13: the File menu (Save, Load, Export SOP), Ctrl+S / Ctrl+O, and the bridge status pill. The real bridge is
// never used: every request to it is aborted (offline) or answered by a route mock (connected).

const BRIDGE = 'http://127.0.0.1:8787'
const CORRUPT = path.join(import.meta.dirname, 'fixtures', 'corrupt.json')
const nodes = (page: Page) => page.locator('.react-flow__node')
const pill = (page: Page) => page.getByTestId('ai-pill')

async function fileMenu(page: Page, item: RegExp) {
  await page.getByRole('button', { name: 'File' }).click()
  await page.getByRole('menuitem', { name: item }).click()
}

async function downloadText(page: Page, act: () => Promise<void>) {
  const [download] = await Promise.all([page.waitForEvent('download'), act()])
  const file = await download.path()
  return { name: download.suggestedFilename(), text: await readFile(file, 'utf8') }
}

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' }

/** Answer the bridge as a connected Claude Code (health and triage), counting triage calls. */
async function mockConnectedBridge(page: Page) {
  const calls = { health: 0, triage: 0 }
  await page.unroute(`${BRIDGE}/**`)
  await page.route(`${BRIDGE}/**`, async (route: Route) => {
    const req = route.request()
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    if (req.url().endsWith('/health')) {
      calls.health++
      return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({ ok: true, claude: true, version: '2.1.0' }) })
    }
    calls.triage++
    return route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify({
      label: 'phishing', score: 0.94, reasons: ['Lookalike sender domain'], attackTags: ['T1566.002'], provider: 'claude-code', model: 'claude-opus-5-5',
    }) })
  })
  return calls
}

test.beforeEach(async ({ page }) => {
  // No bridge: the default for every test unless it mocks one.
  await page.route(`${BRIDGE}/**`, (route) => route.abort('connectionrefused'))
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(page.locator('.react-flow__node[data-id="verdict"]')).toBeVisible()
})

test('Save downloads <slug>.playbook.json that parses back to the playbook', async ({ page }) => {
  const count = await nodes(page).count()
  const { name, text } = await downloadText(page, () => fileMenu(page, /Save playbook/))
  expect(name).toMatch(/^[a-z0-9-]+\.playbook\.json$/)
  const r = parsePlaybook(text)
  expect(r.ok).toBe(true)
  if (r.ok) expect(r.playbook.nodes).toHaveLength(count)
  // Ctrl+S saves too, and the browser's own save dialog never opens.
  const viaKey = await downloadText(page, () => page.keyboard.press('Control+s'))
  expect(viaKey.name).toBe(name)
  expect(parsePlaybook(viaKey.text).ok).toBe(true)
})

test('Loading a corrupt file shows the error in a toast and changes nothing', async ({ page }) => {
  const count = await nodes(page).count()
  const name = await page.getByLabel('Playbook name').inputValue()
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), fileMenu(page, /Load playbook/)])
  await chooser.setFiles(CORRUPT)
  const toast = page.locator('[data-sonner-toast]').filter({ hasText: "Couldn't load corrupt.json" })
  await expect(toast).toBeVisible()
  await expect(toast).toContainText('schemaVersion')
  await expect(toast).toContainText('unchanged')
  await expect(nodes(page)).toHaveCount(count)
  await expect(page.getByLabel('Playbook name')).toHaveValue(name)
})

test('Loading a good file (Ctrl+O) replaces the playbook, and Ctrl+Z brings the old one back', async ({ page }) => {
  const count = await nodes(page).count()
  const saved = await downloadText(page, () => fileMenu(page, /Save playbook/))
  const p = JSON.parse(saved.text)
  p.name = 'Loaded from disk'
  p.nodes = p.nodes.filter((n: { id: string }) => n.id !== 'lessons')
  p.edges = p.edges.filter((e: { source: string; target: string }) => e.source !== 'lessons' && e.target !== 'lessons')
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Control+o')])
  await chooser.setFiles({ name: 'edited.playbook.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(p)) })
  await expect(page.getByLabel('Playbook name')).toHaveValue('Loaded from disk')
  await expect(nodes(page)).toHaveCount(count - 1)
  await page.locator('.react-flow__pane').click()
  await page.keyboard.press('Control+z')
  await expect(nodes(page)).toHaveCount(count)
})

test('Export SOP downloads <slug>-sop.md with the containment approval rule', async ({ page }) => {
  const { name, text } = await downloadText(page, () => fileMenu(page, /Export SOP/))
  expect(name).toMatch(/^[a-z0-9-]+-sop\.md$/)
  expect(text).toContain('requires two approvers')
})

test('With the bridge not running, the pill says offline and Live AI hints at the fallback', async ({ page }) => {
  await expect(pill(page)).toContainText('offline')
  await expect(pill(page)).toHaveText('Bridge offline · cached')
  const live = page.getByRole('switch', { name: 'Live AI' })
  await live.click()
  await expect(live).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByTestId('live-ai')).toHaveAttribute('data-fallback', 'true')
  await expect(page.locator('[data-sonner-toast]').filter({ hasText: 'Bridge offline' })).toContainText('fall back')
  // Still usable: a live replay falls back to the cached result, and the pill's tooltip says why.
  await page.getByTestId('replay-primary').click()
  await expect(page.getByTestId('state-chip')).toHaveText('Running')
  await pill(page).hover()
  // I2: offline at the last health check, so no request is sent; the tooltip says so (M9).
  await expect(page.getByTestId('ai-pill-tooltip').first()).toContainText('Last result: Bridge offline at the last check, used cached')
})

test('A connected bridge (mocked) shows Claude Code connected, and replays ask it once (R28)', async ({ page }) => {
  const calls = await mockConnectedBridge(page)
  await page.reload()
  await expect(pill(page)).toHaveText('Claude Code connected')
  await page.getByRole('switch', { name: 'Live AI' }).click()
  await page.getByRole('button', { name: 'Step', exact: true }).click()
  await expect(page.getByTestId('state-chip')).toHaveText('Paused')
  await page.getByRole('button', { name: 'Reset' }).click()
  await page.getByTestId('replay-primary').click()
  await expect(page.getByTestId('state-chip')).toHaveText('Running')
  expect(calls.triage).toBe(1)
  await pill(page).hover()
  await expect(page.getByTestId('ai-pill-tooltip').first()).toContainText('Live: Claude Code (claude-opus-5-5)')
  expect(calls.health).toBeGreaterThan(0)
})
