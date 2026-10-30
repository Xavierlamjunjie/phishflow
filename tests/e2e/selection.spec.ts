import { expect, test, type Page } from '@playwright/test'

// Multi-select on the canvas (checkpoint 3, I1) and the Delete key's scope (M1). Live AI stays off.

const node = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="${id}"]`)
const nodes = (page: Page) => page.locator('.react-flow__node')
const selected = (page: Page) => page.locator('.react-flow__node.selected')
const inspectorLabel = (page: Page) => page.getByRole('complementary', { name: 'Inspector' }).getByLabel('Step label')

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(node(page, 'verdict')).toBeVisible()
})

test('Ctrl-click and Shift-click add to the selection; Delete removes them all as one undoable edit', async ({ page }) => {
  await node(page, 'headers').click()
  await node(page, 'urls').click({ modifiers: ['Control'] })
  await expect(selected(page)).toHaveCount(2)
  // The primary selection (the last one clicked) drives the inspector.
  await expect(inspectorLabel(page)).toHaveValue('URL analysis')
  await node(page, 'ai').click({ modifiers: ['Shift'] })
  await expect(selected(page)).toHaveCount(3)
  await expect(inspectorLabel(page)).toHaveValue('AI triage')

  await page.keyboard.press('Delete')
  await expect(nodes(page)).toHaveCount(6)
  for (const id of ['headers', 'urls', 'ai']) await expect(node(page, id)).toHaveCount(0)
  await expect(page.locator('.react-flow__edge[data-id="e-intake-headers"]')).toHaveCount(0)

  // One undo brings all three back, with their edges.
  await page.keyboard.press('Control+z')
  await expect(nodes(page)).toHaveCount(9)
  await expect(page.locator('.react-flow__edge[data-id="e-intake-headers"]')).toHaveCount(1)
  await expect(page.locator('.react-flow__edge[data-id="e-urls-ai"]')).toHaveCount(1)
})

test('Shift-drag on the pane box-selects; Backspace deletes the box', async ({ page }) => {
  const a = (await node(page, 'intake').boundingBox())!
  const b = (await node(page, 'headers').boundingBox())!
  await page.keyboard.down('Shift')
  await page.mouse.move(a.x - 12, a.y - 12)
  await page.mouse.down()
  await page.mouse.move(b.x + b.width + 24, b.y + b.height + 24, { steps: 10 })
  await page.mouse.up()
  await page.keyboard.up('Shift')
  await expect(selected(page)).toHaveCount(2)
  await expect(node(page, 'intake')).toHaveClass(/selected/)
  await expect(node(page, 'headers')).toHaveClass(/selected/)

  await page.keyboard.press('Backspace')
  await expect(nodes(page)).toHaveCount(7)
  await page.keyboard.press('Control+z')
  await expect(nodes(page)).toHaveCount(9)
})

test('M1: Delete and Backspace do nothing while focus is on a toolbar button or a field', async ({ page }) => {
  await node(page, 'lessons').click()
  await expect(node(page, 'lessons')).toHaveClass(/selected/)

  await page.getByRole('button', { name: 'Step', exact: true }).focus()
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Delete')
  await page.getByRole('button', { name: 'Compare' }).focus()
  await page.keyboard.press('Delete')
  await page.getByLabel('Playbook name').focus()
  await page.keyboard.press('End')
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Escape')
  await expect(nodes(page)).toHaveCount(9)

  // Back on the canvas, Delete acts.
  await node(page, 'lessons').click()
  await page.keyboard.press('Delete')
  await expect(nodes(page)).toHaveCount(8)
})
