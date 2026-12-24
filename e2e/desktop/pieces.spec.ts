import { play, plugInKeyboard } from '../fakeMidi'
import { expect, test } from '../fixtures'

test.beforeEach(async ({ page }) => plugInKeyboard(page))

// A C major scale up and down, written for these tests (e2e/files).
const SCALE = [60, 62, 64, 65, 67, 65, 64, 62, 60]

test('Pieces adds a score, follows it to the end and keeps it', async ({
  page,
}) => {
  await page.goto('./')
  await page.getByRole('radio', { name: 'Pieces' }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '＋ Add a piece' }).click()
  await (await chooser).setFiles('e2e/files/scale.musicxml')

  const score = page.getByRole('img', { name: 'The score' })
  await expect(score.locator('svg')).toBeAttached()
  await expect(page.getByText('bar 1 / 3')).toBeVisible()

  // Waits for me: each right note moves it on.
  for (const note of SCALE) await play(page, [note], 100)
  await expect(page.getByText('3 of 3 bars')).toBeVisible()

  // The file is in IndexedDB: a reload still has it.
  await page.reload()
  await page.getByRole('radio', { name: 'Pieces' }).click()
  await expect(page.getByRole('button', { name: /scale/ })).toBeVisible()
})
