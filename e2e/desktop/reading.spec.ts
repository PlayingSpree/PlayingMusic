import { play, plugInKeyboard } from '../fakeMidi'
import { expect, test } from '../fixtures'

test.beforeEach(async ({ page }) => plugInKeyboard(page))

test('Reading draws a page and says when a note is wrong', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('radio', { name: 'Reading' }).click()
  await page.getByRole('button', { name: 'Read at level 1' }).click()
  await page.getByRole('button', { name: 'Start reading ▶' }).click()

  const sheet = page.getByRole('img', { name: 'A page of sheet music' })
  await expect(sheet.locator('svg path').first()).toBeAttached()
  await expect(page.getByText('0 / 5', { exact: true })).toBeVisible()

  // The page is random and only a wrong note is answered, so this one is below
  // every page: they start at C2 (36).
  await play(page, [34])
  await expect(page.getByRole('status')).toHaveText(/\S/)

  await page.getByRole('button', { name: 'End' }).click()
  await expect(page.getByRole('radio', { name: 'Reading' })).toBeChecked()
})

test('Without marks a page says nothing until it is graded', async ({
  page,
}) => {
  await page.goto('./')
  await page.getByRole('radio', { name: 'Reading' }).click()
  await page.getByRole('button', { name: 'Read at level 1' }).click()
  await page.getByRole('switch', { name: 'No marks' }).click()
  await page.getByRole('button', { name: 'Start reading ▶' }).click()
  const sheet = page.getByRole('img', { name: 'A page of sheet music' })
  await expect(sheet.locator('svg path').first()).toBeAttached()

  await play(page, [34])
  await expect(page.getByRole('status')).toHaveCount(0)
  await page.getByRole('button', { name: 'Grade it now' }).click()
  await expect(page.getByRole('status')).toContainText('notes right')
})
