import { expect, test, type Page } from '@playwright/test'

// The node inspector in the editor (Task 11): selection drives it, edits go through the store's updateNode.
// The store is observed through its autosave (localStorage, debounced 500 ms), which serialises store.playbook.

const AUTOSAVE_KEY = 'phishflow.autosave.v1'
type SavedNode = { id: string; label: string; durationMin: number; attackTags: string[]; config: Record<string, unknown> }

/** The node as the store holds it, read back from the autosave (null until the first edit is saved). */
async function storedNode(page: Page, id: string): Promise<SavedNode | null> {
  return page.evaluate(([key, nodeId]) => {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const nodes = (JSON.parse(raw) as { nodes: SavedNode[] }).nodes
    return nodes.find((n) => n.id === nodeId) ?? null
  }, [AUTOSAVE_KEY, id] as const)
}

const inspector = (page: Page) => page.getByRole('complementary', { name: 'Inspector' })

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(page.locator('.react-flow__node[data-id="verdict"]')).toBeVisible()
})

test('with nothing selected the inspector shows the case, its sources and the provenance legend', async ({ page }) => {
  const panel = inspector(page)
  await expect(panel.getByText('Podesta 2016', { exact: false }).first()).toBeVisible()
  await expect(panel.getByRole('heading', { name: /sources/i })).toBeVisible()
  await expect(panel.getByRole('link').first()).toHaveAttribute('href', /^https:\/\//)
  const legend = panel.getByTestId('provenance-legend')
  await expect(legend).toContainText('Sourced')
  await expect(legend).toContainText('Reconstructed for simulation')
})

test('Human verdict: forced choice, 2 approvers, human gate, and no replay yet', async ({ page }) => {
  await page.locator('.react-flow__node[data-id="verdict"]').click()
  const panel = inspector(page)
  await expect(panel.getByTestId('inspector-phase')).toContainText('Detection & Analysis')
  await expect(panel.getByLabel('Step label')).toHaveValue('Human verdict')
  await expect(panel.getByTestId('verdict-mode')).toHaveText('Forced choice · 2 approvers')
  await expect(panel.getByTestId('human-gate')).toBeVisible()
  await expect(panel.getByTestId('human-gate')).toHaveText(/human gate/i)
  await expect(panel.getByTestId('human-gate')).toHaveCSS('text-transform', 'uppercase')
  await expect(panel.getByText(/run a replay/i)).toBeVisible()
})

test('switching the Human verdict to Free text keeps duration and switch in step with the store', async ({ page }) => {
  await page.locator('.react-flow__node[data-id="verdict"]').click()
  const panel = inspector(page)
  const duration = panel.getByTestId('duration-input')
  const twoPerson = panel.getByRole('switch', { name: 'Two-person approval' })

  await panel.getByRole('combobox', { name: 'Verdict input' }).click()
  await page.getByRole('option', { name: 'Free text' }).click()

  await expect(panel.getByRole('combobox', { name: 'Verdict input' })).toHaveText('Free text')
  await expect(panel.getByTestId('verdict-mode')).toHaveText('Free text · 2 approvers')
  // The canvas node reads the same store.
  await expect(page.locator('.react-flow__node[data-id="verdict"]')).toContainText('Free text · 2 approvers')

  await expect.poll(async () => (await storedNode(page, 'verdict'))?.config.verdictInput).toBe('free-text')
  const saved = (await storedNode(page, 'verdict'))!
  await expect(duration).toHaveValue(String(saved.durationMin))
  await expect(twoPerson).toHaveAttribute('aria-checked', String(saved.config.twoPersonApproval))
  expect(saved.durationMin).toBe(15)
  expect(saved.config.twoPersonApproval).toBe(true)

  // Edit both and read them back.
  await duration.fill('20')
  await duration.press('Enter')
  await twoPerson.click()
  await expect.poll(async () => (await storedNode(page, 'verdict'))?.config.twoPersonApproval).toBe(false)
  const after = (await storedNode(page, 'verdict'))!
  expect(after.durationMin).toBe(20)
  await expect(duration).toHaveValue(String(after.durationMin))
  await expect(twoPerson).toHaveAttribute('aria-checked', 'false')
  await expect(panel.getByTestId('verdict-mode')).toHaveText('Free text · 1 approver')
})

test('an invalid duration names the problem and never reaches the store', async ({ page }) => {
  await page.locator('.react-flow__node[data-id="verdict"]').click()
  const duration = inspector(page).getByTestId('duration-input')
  await duration.fill('-3')
  await duration.press('Enter')
  await expect(inspector(page).getByRole('alert')).toHaveText(/whole minutes/i)
  await expect(duration).toHaveAttribute('aria-invalid', 'true')
  await duration.press('Escape')
  await expect(duration).toHaveValue('15')
  await page.waitForTimeout(700) // past the autosave debounce: nothing was edited
  expect(await storedNode(page, 'verdict')).toBeNull()
})

test('ATT&CK tags: add with Enter, reject a non-technique, remove with the chip button', async ({ page }) => {
  await page.locator('.react-flow__node[data-id="verdict"]').click()
  const panel = inspector(page)
  const add = panel.getByLabel('Add ATT&CK technique')
  await add.fill('t1566.002')
  await add.press('Enter')
  await expect(panel.getByRole('list', { name: 'ATT&CK techniques' })).toContainText('T1566.002')
  await expect.poll(async () => (await storedNode(page, 'verdict'))?.attackTags).toEqual(['T1566.002'])
  await add.fill('phish')
  await add.press('Enter')
  await expect(panel.getByRole('alert')).toContainText('ATT&CK technique ID')
  await panel.getByRole('button', { name: 'Remove T1566.002' }).click()
  await expect.poll(async () => (await storedNode(page, 'verdict'))?.attackTags).toEqual([])
})

test('Containment switches use control names, never raw control ids (R22)', async ({ page }) => {
  await page.locator('.react-flow__node[data-id="contain"]').click()
  const panel = inspector(page)
  for (const name of ['Credentials reset', 'Sessions revoked', 'MFA enforced', 'Domain blocked', 'Email purged']) {
    await expect(panel.getByRole('switch', { name })).toBeVisible()
  }
  await expect(panel).not.toContainText(/credentialsReset|sessionsRevoked|mfaEnforced|domainBlocked|emailPurged|userWarned/)
  await panel.getByRole('switch', { name: 'Email purged' }).click()
  await expect.poll(async () => (await storedNode(page, 'contain'))?.config.purgeEmail).toBe(false)
  await expect(panel).toContainText('Applies Credentials reset, Sessions revoked, MFA enforced, Domain blocked when the step finishes.')
})

test('typing Backspace in an inspector field never deletes the selected node', async ({ page }) => {
  await page.locator('.react-flow__node[data-id="verdict"]').click()
  const label = inspector(page).getByLabel('Step label')
  await label.click()
  await label.press('End')
  await label.press('Backspace')
  await label.press('Enter')
  await expect(page.locator('.react-flow__node[data-id="verdict"]')).toBeVisible()
  await expect(page.locator('.react-flow__node[data-id="verdict"]')).toContainText('Human verdic')
})
