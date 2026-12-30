import { plugInKeyboard } from '../fakeMidi'
import { expect, test } from '../fixtures'

test.beforeEach(async ({ page }) => plugInKeyboard(page))

test('Settings keeps a changed goal over a reload', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()

  // Both sides' tabs open.
  await page.getByRole('tab', { name: 'Chords & scales' }).click()
  await expect(page.getByText('Judgment delay')).toBeVisible()
  await page.getByRole('tab', { name: 'Melodies' }).click()
  await expect(page.getByText('Drone volume')).toBeVisible()

  await page.getByRole('button', { name: 'Increase daily goal' }).click()
  await page.reload()
  await expect(page.getByText('0 / 15 min today')).toBeVisible()

  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: '← Home' }).click()
  await expect(
    page.getByRole('heading', { name: 'PlayingMusic', level: 1 }),
  ).toBeVisible()
})

test('Settings has nothing of the drill the routine replaced', async ({
  page,
}) => {
  await page.goto('./')
  await page.getByRole('radio', { name: 'Chords' }).click()
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByText('Unlocks', { exact: true })).toBeVisible()
  await expect(page.getByText(/daily (practice|split)/i)).toHaveCount(0)
})
