import { play, plugInKeyboard } from '../fakeMidi'
import { expect, test } from '../fixtures'

test.beforeEach(async ({ page }) => plugInKeyboard(page))

test('Reading draws a page and judges a note', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('radio', { name: 'Reading' }).click()
  await page.getByRole('button', { name: 'Read at level 1' }).click()
  await page.getByRole('button', { name: 'Start reading ▶' }).click()

  const sheet = page.getByRole('img', { name: 'A page of sheet music' })
  await expect(sheet.locator('svg path').first()).toBeAttached()
  await expect(page.getByText('0 / 5', { exact: true })).toBeVisible()

  // Right or wrong, the page answers the note.
  await play(page, [60])
  await expect(page.getByRole('status')).toHaveText(/\S/)

  await page.getByRole('button', { name: 'End' }).click()
  await expect(page.getByRole('radio', { name: 'Reading' })).toBeChecked()
})
