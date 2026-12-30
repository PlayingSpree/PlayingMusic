import { plugInKeyboard } from '../fakeMidi'
import { expect, test } from '../fixtures'

test.beforeEach(async ({ page }) => plugInKeyboard(page))

test('Home opens every part and finds the keyboard', async ({ page }) => {
  await page.goto('./')
  await expect(
    page.getByRole('heading', { name: 'PlayingMusic', level: 1 }),
  ).toBeVisible()
  await expect(page.getByText('Smoke test keyboard')).toBeVisible()

  const parts: [string, RegExp | string][] = [
    ['Chords', 'Start practicing ▶'],
    ['Scales', 'Start practicing ▶'],
    ['Reading', 'Find my level ▶'],
    ['Course', /^Left note, right chord/],
    ['Pieces', '＋ Add a piece'],
    ['Theory', /^Key signatures/],
    ['Melodies', /^Major/],
  ]
  for (const [part, button] of parts) {
    await page.getByRole('radio', { name: part }).click()
    await expect(page.getByRole('radio', { name: part })).toBeChecked()
    await expect(page.getByRole('button', { name: button })).toBeVisible()
  }

  // The part last picked is the one Home opens on.
  await page.reload()
  await expect(page.getByRole('radio', { name: 'Melodies' })).toBeChecked()

  const licenses = await page.request.get('./licenses.txt')
  expect(licenses.ok()).toBe(true)
})
