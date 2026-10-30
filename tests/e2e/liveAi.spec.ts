import { expect, test } from '@playwright/test'

// Live AI feedback in the real UI (checkpoint 3, I2 and M4). The bridge is never started: every request to it is
// answered by page.route, so no claude process runs.

const BRIDGE = 'http://127.0.0.1:8787'

test('a hanging bridge: "Asking AI…" and "Asking…", Cancel replays with the fallback', async ({ page }) => {
  await page.route(`${BRIDGE}/health`, (r) => r.fulfill({ json: { claude: true, version: '2.1.0' }, headers: { 'Access-Control-Allow-Origin': '*' } }))
  let triageCalls = 0
  // Never answered: the request hangs until the page aborts it.
  await page.route(`${BRIDGE}/triage`, () => { triageCalls++ })
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(page.getByTestId('ai-pill')).toContainText('Claude Code connected')

  await page.getByRole('switch', { name: 'Live AI' }).click()
  await page.getByTestId('replay-primary').click()
  await expect(page.getByTestId('state-chip')).toHaveText('Asking AI…')
  await expect(page.getByTestId('replay-primary')).toHaveText('Asking…')
  await expect(page.getByTestId('replay-primary')).toBeDisabled()
  expect(triageCalls).toBe(1)

  await page.getByTestId('cancel-ai').click()
  await expect(page.getByTestId('state-chip')).toHaveText(/Running|Complete/)
  await expect(page.locator('.react-flow__node[data-id="ai"]')).toContainText('Cached')
  await expect(page.getByTestId('cancel-ai')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Step', exact: true })).toBeVisible()
})

test('the bridge is offline at the last health check: Live AI replays at once with the fallback, no request', async ({ page }) => {
  let triageCalls = 0
  await page.route(`${BRIDGE}/health`, (r) => r.abort('connectionrefused'))
  await page.route(`${BRIDGE}/triage`, (r) => { triageCalls++; return r.abort('connectionrefused') })
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(page.getByTestId('ai-pill')).toContainText('Bridge offline')
  await page.getByRole('switch', { name: 'Live AI' }).click()
  await page.getByTestId('replay-primary').click()
  await expect(page.getByTestId('state-chip')).toHaveText('Running')
  expect(triageCalls).toBe(0)
})
