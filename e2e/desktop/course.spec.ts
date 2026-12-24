import { plugInKeyboard } from '../fakeMidi'
import { expect, test } from '../fixtures'

test.beforeEach(async ({ page }) => plugInKeyboard(page))

// The bars run on the audio clock (PIANO.md §6.11): Listen hands over to the
// player only if the clock is moving, and a beat left unplayed is marked.
test('Course plays its bars on the clock and hands over', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('radio', { name: 'Course' }).click()
  await page.getByRole('button', { name: /^Left note, right chord/ }).click()
  await page.getByRole('button', { name: 'Start ▶' }).click()

  await expect(page.getByRole('heading', { name: 'Listen' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Right hand' })).toBeVisible({
    timeout: 15_000,
  })
  await expect(page.getByText('✕ missed').first()).toBeVisible({
    timeout: 10_000,
  })

  await page.getByRole('button', { name: 'End' }).click()
  await expect(page.getByRole('radio', { name: 'Course' })).toBeChecked()
})
